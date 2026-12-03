import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { CreateExchangeRateDto } from './dto/create-exchange-rate.dto';
import { AUTO_RATE_SOURCES, AutoRateSource } from './dto/select-exchange-rate-source.dto';

interface ExternalRateItem {
  fuente?: string;
  promedio?: number;
  fechaActualizacion?: string;
}

export interface RateSourceOption {
  source: AutoRateSource;
  label: string;
  rate: number | null;
  updatedAt: string | null;
}

const AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000;

@Injectable()
export class ExchangeRateService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExchangeRateService.name);
  private syncTimer: NodeJS.Timeout | null = null;
  private startupTimer: NodeJS.Timeout | null = null;
  private lastSyncAt: string | null = null;
  private cachedSources: Record<AutoRateSource, { rate: number | null; updatedAt: string | null }> = {
    BCV: { rate: null, updatedAt: null },
    PARALELO: { rate: null, updatedAt: null },
    EUR_BCV: { rate: null, updatedAt: null },
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit() {
    this.startupTimer = setTimeout(() => {
      void this.syncExternalRates().catch((err) => {
        this.logger.warn(`Sincronización inicial de tasa falló: ${err?.message || err}`);
      });
    }, 3000);

    this.syncTimer = setInterval(() => {
      void this.syncExternalRates().catch((err) => {
        this.logger.warn(`Sincronización automática de tasa falló: ${err?.message || err}`);
      });
    }, AUTO_SYNC_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.syncTimer) clearInterval(this.syncTimer);
  }

  async getActiveRate() {
    const rate = await this.prisma.exchangeRate.findFirst({
      where: { isActive: true },
      orderBy: { effectiveDate: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!rate) {
      throw new NotFoundException('No hay tasa de cambio BCV configurada');
    }

    return rate;
  }

  async getHistory(limit = 30) {
    return this.prisma.exchangeRate.findMany({
      take: limit,
      orderBy: { effectiveDate: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
    });
  }

  async getSourcesOverview() {
    if (!this.lastSyncAt) {
      await this.syncExternalRates().catch(() => null);
    }

    const active = await this.prisma.exchangeRate.findFirst({
      where: { isActive: true },
      orderBy: { effectiveDate: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    const sources: RateSourceOption[] = [
      { source: 'BCV', label: 'USD BCV', ...this.cachedSources.BCV },
      { source: 'PARALELO', label: 'USD Paralelo', ...this.cachedSources.PARALELO },
      { source: 'EUR_BCV', label: 'EUR BCV', ...this.cachedSources.EUR_BCV },
    ];

    return {
      active,
      sources,
      lastSyncAt: this.lastSyncAt,
      autoSyncIntervalMinutes: AUTO_SYNC_INTERVAL_MS / 60000,
    };
  }

  async setDailyRate(dto: CreateExchangeRateDto, userId: string) {
    const roundedRate = Math.round(dto.rate * 100) / 100;
    const source = dto.source || 'BCV';

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.exchangeRate.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });

      return tx.exchangeRate.create({
        data: {
          rate: roundedRate,
          source,
          isActive: true,
          createdById: userId,
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
        },
      });
    });

    this.realtime.emitExchangeRateUpdated({
      rate: created.rate.toString(),
      source: created.source,
      effectiveDate: created.effectiveDate,
    });

    return created;
  }

  async selectSource(source: AutoRateSource, userId: string) {
    if (!this.cachedSources[source].rate) {
      await this.syncExternalRates();
    }

    const fetched = this.cachedSources[source].rate;
    if (!fetched || fetched <= 0) {
      throw new BadGatewayException(`No se pudo obtener la tasa actual para ${source}`);
    }

    await this.setDailyRate({ rate: fetched, source }, userId);
    return this.getSourcesOverview();
  }

  async syncExternalRates(userId?: string) {
    const [dolaresRes, eurosRes] = await Promise.all([
      fetch('https://ve.dolarapi.com/v1/dolares', { signal: AbortSignal.timeout(10000) }),
      fetch('https://ve.dolarapi.com/v1/euros', { signal: AbortSignal.timeout(10000) }),
    ]);

    if (!dolaresRes.ok && !eurosRes.ok) {
      throw new BadGatewayException('No se pudo consultar el servicio externo de tasas');
    }

    const dolares: ExternalRateItem[] = dolaresRes.ok ? await dolaresRes.json() : [];
    const euros: ExternalRateItem[] = eurosRes.ok ? await eurosRes.json() : [];

    const bcv = dolares.find((item) => item.fuente === 'oficial');
    const paralelo = dolares.find((item) => item.fuente === 'paralelo');
    const eurBcv = euros.find((item) => item.fuente === 'oficial');

    if (bcv?.promedio) {
      this.cachedSources.BCV = {
        rate: Math.round(bcv.promedio * 100) / 100,
        updatedAt: bcv.fechaActualizacion || new Date().toISOString(),
      };
    }
    if (paralelo?.promedio) {
      this.cachedSources.PARALELO = {
        rate: Math.round(paralelo.promedio * 100) / 100,
        updatedAt: paralelo.fechaActualizacion || new Date().toISOString(),
      };
    }
    if (eurBcv?.promedio) {
      this.cachedSources.EUR_BCV = {
        rate: Math.round(eurBcv.promedio * 100) / 100,
        updatedAt: eurBcv.fechaActualizacion || new Date().toISOString(),
      };
    }

    this.lastSyncAt = new Date().toISOString();

    const active = await this.prisma.exchangeRate.findFirst({
      where: { isActive: true },
      orderBy: { effectiveDate: 'desc' },
    });

    const targetSource: AutoRateSource | null = !active
      ? 'BCV'
      : (AUTO_RATE_SOURCES as readonly string[]).includes(active.source)
        ? (active.source as AutoRateSource)
        : null;

    if (targetSource) {
      const nextRate = this.cachedSources[targetSource].rate;
      const currentRate = active ? Number(active.rate) : null;

      if (nextRate && nextRate > 0 && currentRate !== nextRate) {
        const actorId = userId || active?.createdById || (await this.findFallbackAdminId());
        if (actorId) {
          await this.setDailyRate({ rate: nextRate, source: targetSource }, actorId);
          this.logger.log(`Tasa ${targetSource} actualizada automáticamente a Bs. ${nextRate}`);
        }
      }
    }

    return this.getSourcesOverview();
  }

  private async findFallbackAdminId(): Promise<string | null> {
    const admin = await this.prisma.user.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return admin?.id ?? null;
  }
}
