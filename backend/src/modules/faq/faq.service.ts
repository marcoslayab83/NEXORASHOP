import { Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { CreateFaqCategoryDto, CreateFaqEntryDto, UpdateFaqEntryDto } from './dto/faq.dto';

export interface FaqMatchResult {
  shouldPauseAuto: boolean;
  pauseReason: string | null;
  matchedFaq: {
    id: string;
    title: string;
    allowAutoReply: boolean;
    confidence: number;
    resolvedText: string;
    attachmentPath: string | null;
    attachmentType: string | null;
  } | null;
}

@Injectable()
export class FaqService {
  private readonly attachmentsDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {
    const baseStorage = process.env.STORAGE_PATH || '/app/storage';
    this.attachmentsDir = path.join(baseStorage, 'faq-attachments');
    fs.mkdirSync(this.attachmentsDir, { recursive: true });
  }

  async listCategories() {
    return this.prisma.faqCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createCategory(dto: CreateFaqCategoryDto) {
    return this.prisma.faqCategory.upsert({
      where: { name: dto.name.trim() },
      update: { description: dto.description?.trim() || null, isActive: true },
      create: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
      },
    });
  }

  async listEntries(categoryId?: string) {
    return this.prisma.faqEntry.findMany({
      where: categoryId ? { categoryId } : undefined,
      orderBy: [{ usageCount: 'desc' }, { title: 'asc' }],
      include: { category: true },
    });
  }

  async createEntry(dto: CreateFaqEntryDto) {
    return this.prisma.faqEntry.create({
      data: {
        categoryId: dto.categoryId,
        title: dto.title.trim(),
        triggerKeywords: dto.triggerKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
        sampleQuestions: (dto.sampleQuestions || []).map((q) => q.trim()).filter(Boolean),
        responseTemplate: dto.responseTemplate.trim(),
        confidenceThreshold: dto.confidenceThreshold ?? 0.8,
        allowAutoReply: dto.allowAutoReply ?? false,
        isActive: dto.isActive ?? true,
        createdFromMessageId: dto.createdFromMessageId || null,
      },
      include: { category: true },
    });
  }

  async updateEntry(id: string, dto: UpdateFaqEntryDto) {
    const existing = await this.prisma.faqEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Entrada FAQ no encontrada');

    return this.prisma.faqEntry.update({
      where: { id },
      data: {
        categoryId: dto.categoryId,
        title: dto.title?.trim(),
        triggerKeywords: dto.triggerKeywords?.map((k) => k.trim().toLowerCase()).filter(Boolean),
        sampleQuestions: dto.sampleQuestions?.map((q) => q.trim()).filter(Boolean),
        responseTemplate: dto.responseTemplate?.trim(),
        confidenceThreshold: dto.confidenceThreshold,
        allowAutoReply: dto.allowAutoReply,
        isActive: dto.isActive,
      },
      include: { category: true },
    });
  }

  async saveAttachment(id: string, file: Express.Multer.File) {
    const existing = await this.prisma.faqEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Entrada FAQ no encontrada');

    const safeName = `${id}_${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const fullPath = path.join(this.attachmentsDir, safeName);
    fs.writeFileSync(fullPath, file.buffer);

    return this.prisma.faqEntry.update({
      where: { id },
      data: {
        attachmentPath: fullPath,
        attachmentType: file.mimetype,
      },
    });
  }

  async matchInboundMessage(text: string, conversationId: string): Promise<FaqMatchResult> {
    const normalized = text.toLowerCase().trim();

    // Reglas de pausa humana automática en modo AUTO_SAFE
    if (/(factura|nota de cr[eé]dito|rif|seniat|devoluci[oó]n)/i.test(normalized)) {
      return {
        shouldPauseAuto: true,
        pauseReason: 'FISCAL_DOCUMENT_REQUEST',
        matchedFaq: null,
      };
    }

    // Si pide precio/cotización de múltiples artículos (varias líneas o comas con cantidades)
    const lineCount = normalized.split('\n').filter((l) => l.trim().length > 0).length;
    if (lineCount >= 3 || (normalized.includes(',') && /(precio|cu[aá]nto|cotiza)/i.test(normalized))) {
      return {
        shouldPauseAuto: true,
        pauseReason: 'MULTI_ITEM_QUERY',
        matchedFaq: null,
      };
    }

    const entries = await this.prisma.faqEntry.findMany({
      where: { isActive: true },
    });

    let bestEntry: (typeof entries)[number] | null = null;
    let bestScore = 0;

    for (const entry of entries) {
      if (entry.triggerKeywords.length === 0) continue;
      let hits = 0;
      for (const kw of entry.triggerKeywords) {
        if (normalized.includes(kw.toLowerCase())) {
          hits++;
        }
      }
      if (hits > 0) {
        const score = Math.min(1, 0.55 + (hits / entry.triggerKeywords.length) * 0.45);
        if (score > bestScore) {
          bestScore = score;
          bestEntry = entry;
        }
      }
    }

    if (!bestEntry || bestScore < Number(bestEntry.confidenceThreshold)) {
      return {
        shouldPauseAuto: false,
        pauseReason: null,
        matchedFaq: null,
      };
    }

    const resolvedText = await this.resolveTemplateVariables(
      bestEntry.responseTemplate,
      normalized,
      conversationId,
    );

    return {
      shouldPauseAuto: false,
      pauseReason: null,
      matchedFaq: {
        id: bestEntry.id,
        title: bestEntry.title,
        allowAutoReply: bestEntry.allowAutoReply,
        confidence: Math.round(bestScore * 100) / 100,
        resolvedText,
        attachmentPath: bestEntry.attachmentPath,
        attachmentType: bestEntry.attachmentType,
      },
    };
  }

  async resolveTemplateVariables(
    template: string,
    inboundText: string,
    conversationId: string,
  ): Promise<string> {
    let result = template;

    if (result.includes('{{tasa_bcv}}')) {
      const rateObj = await this.exchangeRateService.getActiveRate().catch(() => null);
      const rateStr = rateObj ? `Bs. ${Number(rateObj.rate).toFixed(2)}` : 'N/D';
      result = result.replace(/\{\{tasa_bcv\}\}/g, rateStr);
    }

    if (result.includes('{{producto_precio}}') || result.includes('{{producto_stock}}')) {
      const words = inboundText
        .replace(/[^a-z0-9áéíóúñ\s-]/gi, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

      let product: Awaited<ReturnType<typeof this.prisma.product.findFirst>> = null;
      for (const word of words) {
        product = await this.prisma.product.findFirst({
          where: {
            isActive: true,
            OR: [
              { sku: { equals: word, mode: 'insensitive' } },
              { description: { contains: word, mode: 'insensitive' } },
            ],
          },
        });
        if (product) break;
      }

      if (product) {
        const rateObj = await this.exchangeRateService.getActiveRate().catch(() => null);
        const rate = rateObj ? Number(rateObj.rate) : 0;
        const priceBs = rate > 0 ? `Bs. ${(Number(product.priceUsd) * rate).toFixed(2)}` : '';
        result = result
          .replace(
            /\{\{producto_precio\}\}/g,
            `${product.description}: $${Number(product.priceUsd).toFixed(2)} (${priceBs})`,
          )
          .replace(
            /\{\{producto_stock\}\}/g,
            `${Number(product.currentStock)} ${product.unitOfMeasure}`,
          );
      } else {
        result = result
          .replace(/\{\{producto_precio\}\}/g, '(producto no especificado)')
          .replace(/\{\{producto_stock\}\}/g, '(consultar disponibilidad)');
      }
    }

    if (result.includes('{{cotizacion_estado}}')) {
      const lastQuote = await this.prisma.quote.findFirst({
        where: { whatsappConversationId: conversationId },
        orderBy: { createdAt: 'desc' },
      });
      const quoteStr = lastQuote
        ? `${lastQuote.quoteNumber} (${lastQuote.status}) - $${Number(lastQuote.totalUsd).toFixed(2)}`
        : 'Sin cotizaciones recientes';
      result = result.replace(/\{\{cotizacion_estado\}\}/g, quoteStr);
    }

    return result;
  }
}
