import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { CreateExchangeRateDto } from './dto/create-exchange-rate.dto';

@Injectable()
export class ExchangeRateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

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

  async setDailyRate(dto: CreateExchangeRateDto, userId: string) {
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.exchangeRate.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });

      return tx.exchangeRate.create({
        data: {
          rate: dto.rate,
          source: dto.source || 'BCV',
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
}
