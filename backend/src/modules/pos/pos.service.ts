import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashSessionStatus,
  Currency,
  DocumentType,
  KardexMovementType,
  KardexReason,
  PaymentMethod,
  PaymentStatus,
  QuoteStatus,
  TaxStatus,
} from '@prisma/client';
import { nextSequenceNumber, round2 } from '../../common/sequence.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';
import { CreateCommercialDocumentDto } from './dto/create-document.dto';

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRateService: ExchangeRateService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listDocuments(params: { documentType?: DocumentType; limit?: number }) {
    return this.prisma.commercialDocument.findMany({
      where: params.documentType ? { documentType: params.documentType } : undefined,
      take: params.limit || 50,
      orderBy: { issuedAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, rif: true, isSpecialTaxpayer: true } },
        user: { select: { id: true, fullName: true } },
        affectedDocument: { select: { id: true, documentNumber: true, controlNumber: true } },
        items: true,
        payments: true,
      },
    });
  }

  async findById(id: string) {
    const doc = await this.prisma.commercialDocument.findUnique({
      where: { id },
      include: {
        customer: true,
        user: { select: { id: true, fullName: true } },
        affectedDocument: true,
        creditNotes: { include: { items: true } },
        items: true,
        payments: true,
      },
    });
    if (!doc) throw new NotFoundException('Documento comercial no encontrado');
    return doc;
  }

  async issueDocument(dto: CreateCommercialDocumentDto, userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) throw new NotFoundException('Cliente no encontrado');

    const activeRate = await this.exchangeRateService.getActiveRate();
    const rate = Number(activeRate.rate);

    const openSession = await this.prisma.cashRegisterSession.findFirst({
      where: { userId, status: CashSessionStatus.OPEN },
    });

    const isFiscal = dto.documentType === DocumentType.FAC;

    const result = await this.prisma.$transaction(async (tx) => {
      if (dto.quoteId) {
        const quote = await tx.quote.findUnique({ where: { id: dto.quoteId } });
        if (!quote) throw new NotFoundException('Cotización no encontrada');
        if (quote.status === QuoteStatus.CONVERTED) {
          throw new BadRequestException('Esta cotización ya fue convertida');
        }
      }

      let exemptSubtotalUsd = 0;
      let taxableBaseUsd = 0;

      const preparedItems: Array<{
        productId: string;
        skuSnapshot: string;
        descriptionSnapshot: string;
        quantity: number;
        unitCostUsdSnapshot: number;
        unitPriceUsd: number;
        unitPriceBs: number;
        taxStatus: TaxStatus;
        lineTotalUsd: number;
        lineTotalBs: number;
        previousStock: number;
        newStock: number;
      }> = [];

      for (const item of dto.items) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product || !product.isActive) {
          throw new BadRequestException(`Producto ${item.productId} no disponible`);
        }

        const prevStock = Number(product.currentStock);
        if (prevStock < item.quantity) {
          throw new BadRequestException(
            `Stock insuficiente para ${product.sku} (${product.description}). Disponible: ${prevStock}`,
          );
        }

        const unitPriceUsd =
          item.unitPriceUsd !== undefined
            ? round2(item.unitPriceUsd)
            : Number(product.priceUsd);
        const unitPriceBs = round2(unitPriceUsd * rate);
        const lineTotalUsd = round2(unitPriceUsd * item.quantity);
        const lineTotalBs = round2(lineTotalUsd * rate);

        if (isFiscal && product.taxStatus === TaxStatus.GRAVADO_16) {
          taxableBaseUsd = round2(taxableBaseUsd + lineTotalUsd);
        } else {
          exemptSubtotalUsd = round2(exemptSubtotalUsd + lineTotalUsd);
        }

        const newStock = prevStock - item.quantity;
        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: newStock },
        });

        preparedItems.push({
          productId: product.id,
          skuSnapshot: product.sku,
          descriptionSnapshot: product.description,
          quantity: item.quantity,
          unitCostUsdSnapshot: Number(product.unitCostUsd),
          unitPriceUsd,
          unitPriceBs,
          taxStatus: product.taxStatus,
          lineTotalUsd,
          lineTotalBs,
          previousStock: prevStock,
          newStock,
        });
      }

      const exemptSubtotalBs = round2(exemptSubtotalUsd * rate);
      const taxableBaseBs = round2(taxableBaseUsd * rate);
      const taxAmountUsd = isFiscal ? round2(taxableBaseUsd * 0.16) : 0;
      const taxAmountBs = isFiscal ? round2(taxAmountUsd * rate) : 0;

      let igtfBaseUsd = 0;
      let totalPaidUsd = 0;
      let hasCredit = false;

      const preparedPayments = dto.payments.map((p) => {
        const isForeign =
          p.isForeignCurrency ??
          (p.currency === Currency.USD && p.paymentMethod !== PaymentMethod.CREDIT);

        const amountUsd =
          p.currency === Currency.USD ? round2(p.amount) : round2(p.amount / rate);
        const amountBs =
          p.currency === Currency.BS ? round2(p.amount) : round2(p.amount * rate);

        if (p.paymentMethod === PaymentMethod.CREDIT) {
          hasCredit = true;
        } else {
          totalPaidUsd = round2(totalPaidUsd + amountUsd);
          if (isFiscal && isForeign) {
            igtfBaseUsd = round2(igtfBaseUsd + amountUsd);
          }
        }

        return {
          cashRegisterSessionId: openSession?.id || null,
          paymentMethod: p.paymentMethod,
          currency: p.currency,
          amount: round2(p.amount),
          amountUsd,
          amountBs,
          isForeignCurrency: isForeign,
          referenceNumber: p.referenceNumber?.trim() || null,
        };
      });

      const igtfAmountUsd = isFiscal ? round2(igtfBaseUsd * 0.03) : 0;
      const igtfAmountBs = isFiscal ? round2(igtfAmountUsd * rate) : 0;

      const totalUsd = round2(
        exemptSubtotalUsd + taxableBaseUsd + taxAmountUsd + igtfAmountUsd,
      );
      const totalBs = round2(totalUsd * rate);

      let paymentStatus: PaymentStatus = PaymentStatus.PAID;
      if (hasCredit || totalPaidUsd === 0) {
        paymentStatus = totalPaidUsd > 0 ? PaymentStatus.PARTIAL : PaymentStatus.CREDIT;
      } else if (totalPaidUsd + 0.05 < totalUsd) {
        if (isFiscal) {
          throw new BadRequestException(
            `Pago insuficiente para Factura Fiscal. Total: $${totalUsd.toFixed(2)}, Pagado: $${totalPaidUsd.toFixed(2)}`,
          );
        }
        paymentStatus = PaymentStatus.PARTIAL;
      }

      const documentNumber = isFiscal
        ? await nextSequenceNumber(tx, 'FAC_NUMBER', 'FAC-', 6)
        : await nextSequenceNumber(tx, 'NE_NUMBER', 'NE-', 6);

      const controlNumber = isFiscal
        ? await nextSequenceNumber(tx, 'FAC_CONTROL', '00-', 8)
        : null;

      const doc = await tx.commercialDocument.create({
        data: {
          documentType: dto.documentType,
          documentNumber,
          controlNumber,
          retentionNumber: dto.retentionNumber?.trim() || null,
          transactionType: '01',
          customerId: customer.id,
          userId,
          cashRegisterSessionId: openSession?.id || null,
          paymentStatus,
          exchangeRate: rate,
          exemptSubtotalUsd,
          exemptSubtotalBs,
          taxableBaseUsd,
          taxableBaseBs,
          taxRatePct: isFiscal ? 16 : 0,
          taxAmountUsd,
          taxAmountBs,
          retainedTaxBs: dto.retainedTaxBs ?? 0,
          igtfBaseUsd,
          igtfAmountUsd,
          igtfAmountBs,
          totalUsd,
          totalBs,
          notes: dto.notes?.trim() || null,
          items: {
            create: preparedItems.map((i) => ({
              productId: i.productId,
              skuSnapshot: i.skuSnapshot,
              descriptionSnapshot: i.descriptionSnapshot,
              quantity: i.quantity,
              unitCostUsdSnapshot: i.unitCostUsdSnapshot,
              unitPriceUsd: i.unitPriceUsd,
              unitPriceBs: i.unitPriceBs,
              taxStatus: i.taxStatus,
              lineTotalUsd: i.lineTotalUsd,
              lineTotalBs: i.lineTotalBs,
            })),
          },
          payments: {
            create: preparedPayments,
          },
        },
        include: {
          customer: true,
          items: true,
          payments: true,
        },
      });

      for (const item of preparedItems) {
        await tx.kardexMovement.create({
          data: {
            productId: item.productId,
            movementType: KardexMovementType.OUT,
            reason: isFiscal ? KardexReason.SALE_FAC : KardexReason.SALE_NE,
            quantity: item.quantity,
            previousStock: item.previousStock,
            newStock: item.newStock,
            unitCostUsd: item.unitCostUsdSnapshot,
            notes: `Emisión ${documentNumber}`,
            documentId: doc.id,
            userId,
          },
        });
      }

      if (dto.quoteId) {
        await tx.quote.update({
          where: { id: dto.quoteId },
          data: {
            status: QuoteStatus.CONVERTED,
            convertedDocumentId: doc.id,
          },
        });
      }

      return doc;
    });

    this.realtime.emitInventoryUpdated({
      action: 'DOCUMENT_ISSUED',
      count: result.items.length,
    });

    return result;
  }

  async issueCreditNote(dto: CreateCreditNoteDto, userId: string) {
    const affected = await this.prisma.commercialDocument.findUnique({
      where: { id: dto.affectedDocumentId },
      include: {
        items: true,
        creditNotes: { include: { items: true } },
      },
    });

    if (!affected) {
      throw new NotFoundException('Factura afectada no encontrada');
    }
    if (affected.documentType !== DocumentType.FAC) {
      throw new BadRequestException(
        'La Nota de Crédito debe vincularse obligatoriamente a una Factura Fiscal (FAC)',
      );
    }

    const rate = Number(affected.exchangeRate);

    // Calcular cantidades ya devueltas en notas de crédito previas
    const returnedQtyByProduct = new Map<string, number>();
    for (const nc of affected.creditNotes) {
      for (const item of nc.items) {
        returnedQtyByProduct.set(
          item.productId,
          (returnedQtyByProduct.get(item.productId) || 0) + Math.abs(Number(item.quantity)),
        );
      }
    }

    const affectedItemMap = new Map(affected.items.map((i) => [i.productId, i]));

    const result = await this.prisma.$transaction(async (tx) => {
      let exemptSubtotalUsd = 0;
      let taxableBaseUsd = 0;

      const ncItems: Array<{
        productId: string;
        skuSnapshot: string;
        descriptionSnapshot: string;
        quantity: number;
        unitCostUsdSnapshot: number;
        unitPriceUsd: number;
        unitPriceBs: number;
        taxStatus: TaxStatus;
        lineTotalUsd: number;
        lineTotalBs: number;
        previousStock: number;
        newStock: number;
      }> = [];

      for (const reqItem of dto.items) {
        const orig = affectedItemMap.get(reqItem.productId);
        if (!orig) {
          throw new BadRequestException(
            `El producto ${reqItem.productId} no pertenece a la factura ${affected.documentNumber}`,
          );
        }

        const alreadyReturned = returnedQtyByProduct.get(reqItem.productId) || 0;
        const maxReturnable = Number(orig.quantity) - alreadyReturned;
        if (reqItem.quantity > maxReturnable) {
          throw new BadRequestException(
            `Cantidad a devolver (${reqItem.quantity}) excede el saldo disponible (${maxReturnable}) para ${orig.skuSnapshot}`,
          );
        }

        const unitPriceUsd = Number(orig.unitPriceUsd);
        const unitPriceBs = Number(orig.unitPriceBs);
        const lineTotalUsd = round2(unitPriceUsd * reqItem.quantity);
        const lineTotalBs = round2(lineTotalUsd * rate);

        if (orig.taxStatus === TaxStatus.EXENTO) {
          exemptSubtotalUsd = round2(exemptSubtotalUsd + lineTotalUsd);
        } else {
          taxableBaseUsd = round2(taxableBaseUsd + lineTotalUsd);
        }

        const product = await tx.product.findUnique({ where: { id: reqItem.productId } });
        if (!product) throw new NotFoundException('Producto no encontrado');

        const previousStock = Number(product.currentStock);
        const newStock = previousStock + reqItem.quantity;

        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: newStock },
        });

        ncItems.push({
          productId: product.id,
          skuSnapshot: orig.skuSnapshot,
          descriptionSnapshot: orig.descriptionSnapshot,
          quantity: reqItem.quantity,
          unitCostUsdSnapshot: Number(orig.unitCostUsdSnapshot),
          unitPriceUsd,
          unitPriceBs,
          taxStatus: orig.taxStatus,
          lineTotalUsd: -lineTotalUsd,
          lineTotalBs: -lineTotalBs,
          previousStock,
          newStock,
        });
      }

      const exemptSubtotalBs = round2(exemptSubtotalUsd * rate);
      const taxableBaseBs = round2(taxableBaseUsd * rate);
      const taxAmountUsd = round2(taxableBaseUsd * 0.16);
      const taxAmountBs = round2(taxAmountUsd * rate);
      const totalUsd = round2(exemptSubtotalUsd + taxableBaseUsd + taxAmountUsd);
      const totalBs = round2(totalUsd * rate);

      const documentNumber = await nextSequenceNumber(tx, 'NC_NUMBER', 'NC-', 6);
      const controlNumber = await nextSequenceNumber(tx, 'FAC_CONTROL', '00-', 8);

      const ncDoc = await tx.commercialDocument.create({
        data: {
          documentType: DocumentType.NC,
          documentNumber,
          controlNumber,
          affectedDocumentId: affected.id,
          transactionType: '03',
          customerId: affected.customerId,
          userId,
          exchangeRate: rate,
          exemptSubtotalUsd: -exemptSubtotalUsd,
          exemptSubtotalBs: -exemptSubtotalBs,
          taxableBaseUsd: -taxableBaseUsd,
          taxableBaseBs: -taxableBaseBs,
          taxRatePct: 16,
          taxAmountUsd: -taxAmountUsd,
          taxAmountBs: -taxAmountBs,
          totalUsd: -totalUsd,
          totalBs: -totalBs,
          notes: dto.notes?.trim() || `Devolución sobre ${affected.documentNumber}`,
          items: {
            create: ncItems.map((i) => ({
              productId: i.productId,
              skuSnapshot: i.skuSnapshot,
              descriptionSnapshot: i.descriptionSnapshot,
              quantity: i.quantity,
              unitCostUsdSnapshot: i.unitCostUsdSnapshot,
              unitPriceUsd: i.unitPriceUsd,
              unitPriceBs: i.unitPriceBs,
              taxStatus: i.taxStatus,
              lineTotalUsd: i.lineTotalUsd,
              lineTotalBs: i.lineTotalBs,
            })),
          },
        },
        include: {
          customer: true,
          affectedDocument: true,
          items: true,
        },
      });

      for (const item of ncItems) {
        await tx.kardexMovement.create({
          data: {
            productId: item.productId,
            movementType: KardexMovementType.IN,
            reason: KardexReason.CREDIT_NOTE,
            quantity: item.quantity,
            previousStock: item.previousStock,
            newStock: item.newStock,
            unitCostUsd: item.unitCostUsdSnapshot,
            notes: `Reingreso por Nota de Crédito ${documentNumber} (FAC ${affected.documentNumber})`,
            documentId: ncDoc.id,
            userId,
          },
        });
      }

      return ncDoc;
    });

    this.realtime.emitInventoryUpdated({
      action: 'CREDIT_NOTE_ISSUED',
      count: result.items.length,
    });

    return result;
  }
}
