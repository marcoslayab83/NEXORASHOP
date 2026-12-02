import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { QuoteStatus, TaxStatus } from '@prisma/client';
import { nextSequenceNumber, round2 } from '../../common/sequence.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { CreateQuoteDto } from './dto/create-quote.dto';

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {}

  async list(status?: QuoteStatus, limit = 50) {
    return this.prisma.quote.findMany({
      where: status ? { status } : undefined,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, rif: true, phone: true } },
        user: { select: { id: true, fullName: true } },
        convertedDocument: {
          select: { id: true, documentType: true, documentNumber: true },
        },
        items: {
          include: {
            product: { select: { id: true, sku: true, unitOfMeasure: true, currentStock: true } },
          },
        },
      },
    });
  }

  async findById(id: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: {
        customer: true,
        user: { select: { id: true, fullName: true } },
        convertedDocument: true,
        items: {
          include: {
            product: { select: { id: true, sku: true, unitOfMeasure: true, currentStock: true } },
          },
        },
      },
    });
    if (!quote) throw new NotFoundException('Cotización no encontrada');
    return quote;
  }

  async create(dto: CreateQuoteDto, userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) throw new NotFoundException('Cliente no encontrado');

    const activeRate = await this.exchangeRateService.getActiveRate();
    const rate = Number(activeRate.rate);

    const productIds = dto.items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let exemptSubtotalUsd = 0;
    let taxableBaseUsd = 0;

    const preparedItems = dto.items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new BadRequestException(`Producto ${item.productId} no existe o está inactivo`);
      }

      const unitPriceUsd =
        item.unitPriceUsd !== undefined ? round2(item.unitPriceUsd) : Number(product.priceUsd);
      const lineTotalUsd = round2(unitPriceUsd * item.quantity);

      if (product.taxStatus === TaxStatus.EXENTO) {
        exemptSubtotalUsd = round2(exemptSubtotalUsd + lineTotalUsd);
      } else {
        taxableBaseUsd = round2(taxableBaseUsd + lineTotalUsd);
      }

      return {
        productId: product.id,
        description: product.description,
        quantity: item.quantity,
        unitPriceUsd,
        taxStatus: product.taxStatus,
        lineTotalUsd,
      };
    });

    const taxAmountUsd = round2(taxableBaseUsd * 0.16);
    const totalUsd = round2(exemptSubtotalUsd + taxableBaseUsd + taxAmountUsd);
    const totalBs = round2(totalUsd * rate);

    const validDays = dto.validDays ?? 7;
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + validDays);

    return this.prisma.$transaction(async (tx) => {
      const quoteNumber = await nextSequenceNumber(tx, 'COT_NUMBER', 'COT-', 6);

      return tx.quote.create({
        data: {
          quoteNumber,
          customerId: customer.id,
          userId,
          status: QuoteStatus.SENT,
          validUntil,
          exchangeRate: rate,
          exemptSubtotalUsd,
          taxableBaseUsd,
          taxAmountUsd,
          totalUsd,
          totalBs,
          notes: dto.notes?.trim() || null,
          whatsappConversationId: dto.whatsappConversationId || null,
          items: {
            create: preparedItems,
          },
        },
        include: {
          customer: true,
          items: {
            include: {
              product: { select: { id: true, sku: true, unitOfMeasure: true } },
            },
          },
        },
      });
    });
  }

  async cancel(id: string) {
    const quote = await this.findById(id);
    if (quote.status === QuoteStatus.CONVERTED) {
      throw new BadRequestException('No se puede cancelar una cotización ya convertida');
    }
    return this.prisma.quote.update({
      where: { id },
      data: { status: QuoteStatus.CANCELLED },
    });
  }
}
