import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashSessionStatus, PaymentMethod } from '@prisma/client';
import * as PDFDocument from 'pdfkit';
import { round2 } from '../../common/sequence.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { CloseSessionDto, OpenSessionDto } from './dto/cash-register.dto';

@Injectable()
export class CashRegisterService {
  constructor(private readonly prisma: PrismaService) {}

  async listRegisters() {
    return this.prisma.cashRegister.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
  }

  async listSessions(limit = 30) {
    return this.prisma.cashRegisterSession.findMany({
      take: limit,
      orderBy: { openedAt: 'desc' },
      include: {
        cashRegister: true,
        user: { select: { id: true, fullName: true } },
      },
    });
  }

  async getActiveSessionWithTotals(userId: string) {
    const session = await this.prisma.cashRegisterSession.findFirst({
      where: { userId, status: CashSessionStatus.OPEN },
      include: {
        cashRegister: true,
        user: { select: { id: true, fullName: true } },
        payments: true,
      },
    });

    if (!session) return null;

    const expected = this.computeExpectedTotals(session, session.payments);
    return {
      ...session,
      ...expected,
    };
  }

  private computeExpectedTotals(
    session: { openingCashBs: unknown; openingCashUsd: unknown },
    payments: Array<{
      paymentMethod: PaymentMethod;
      amountBs: unknown;
      amountUsd: unknown;
    }>,
  ) {
    let cashBs = Number(session.openingCashBs);
    let cashUsd = Number(session.openingCashUsd);
    let posBs = 0;
    let pagoMovilBs = 0;
    let transferBs = 0;
    let zelleUsd = 0;

    for (const p of payments) {
      if (p.paymentMethod === PaymentMethod.CASH_BS) cashBs += Number(p.amountBs);
      else if (p.paymentMethod === PaymentMethod.CASH_USD) cashUsd += Number(p.amountUsd);
      else if (p.paymentMethod === PaymentMethod.POS_CARD) posBs += Number(p.amountBs);
      else if (p.paymentMethod === PaymentMethod.PAGO_MOVIL) pagoMovilBs += Number(p.amountBs);
      else if (p.paymentMethod === PaymentMethod.TRANSFER_BS) transferBs += Number(p.amountBs);
      else if (p.paymentMethod === PaymentMethod.ZELLE_USD) zelleUsd += Number(p.amountUsd);
    }

    return {
      expectedCashBs: round2(cashBs),
      expectedCashUsd: round2(cashUsd),
      expectedPosBs: round2(posBs),
      expectedPagoMovilBs: round2(pagoMovilBs),
      expectedTransferBs: round2(transferBs),
      expectedZelleUsd: round2(zelleUsd),
    };
  }

  async openSession(dto: OpenSessionDto, userId: string) {
    const register = await this.prisma.cashRegister.findUnique({
      where: { id: dto.cashRegisterId },
    });
    if (!register) throw new NotFoundException('Caja no encontrada');

    const existingOpen = await this.prisma.cashRegisterSession.findFirst({
      where: {
        OR: [{ userId }, { cashRegisterId: dto.cashRegisterId }],
        status: CashSessionStatus.OPEN,
      },
    });

    if (existingOpen) {
      throw new BadRequestException('Ya existe una sesión de caja abierta para este usuario o caja');
    }

    return this.prisma.cashRegisterSession.create({
      data: {
        cashRegisterId: dto.cashRegisterId,
        userId,
        status: CashSessionStatus.OPEN,
        openingCashBs: dto.openingCashBs,
        openingCashUsd: dto.openingCashUsd,
      },
      include: { cashRegister: true },
    });
  }

  async closeSession(sessionId: string, dto: CloseSessionDto, userId: string) {
    const session = await this.prisma.cashRegisterSession.findUnique({
      where: { id: sessionId },
      include: { payments: true },
    });

    if (!session) throw new NotFoundException('Sesión de caja no encontrada');
    if (session.userId !== userId) {
      throw new BadRequestException('Solo el cajero que abrió la caja puede cerrarla');
    }
    if (session.status === CashSessionStatus.CLOSED) {
      throw new BadRequestException('Esta sesión de caja ya fue cerrada');
    }

    const expected = this.computeExpectedTotals(session, session.payments);

    const totalExpectedBs =
      expected.expectedCashBs +
      expected.expectedPosBs +
      expected.expectedPagoMovilBs +
      expected.expectedTransferBs;

    const totalCountedBs =
      dto.countedCashBs +
      dto.countedPosBs +
      dto.countedPagoMovilBs +
      dto.countedTransferBs;

    const totalExpectedUsd = expected.expectedCashUsd + expected.expectedZelleUsd;
    const totalCountedUsd = dto.countedCashUsd + dto.countedZelleUsd;

    const differenceBs = round2(totalCountedBs - totalExpectedBs);
    const differenceUsd = round2(totalCountedUsd - totalExpectedUsd);

    return this.prisma.cashRegisterSession.update({
      where: { id: sessionId },
      data: {
        status: CashSessionStatus.CLOSED,
        closedAt: new Date(),
        ...expected,
        countedCashBs: dto.countedCashBs,
        countedCashUsd: dto.countedCashUsd,
        countedPosBs: dto.countedPosBs,
        countedPagoMovilBs: dto.countedPagoMovilBs,
        countedTransferBs: dto.countedTransferBs,
        countedZelleUsd: dto.countedZelleUsd,
        differenceBs,
        differenceUsd,
        notes: dto.notes?.trim() || null,
      },
      include: {
        cashRegister: true,
        user: { select: { id: true, fullName: true } },
      },
    });
  }

  async generateSessionPdf(sessionId: string): Promise<Buffer> {
    const session = await this.prisma.cashRegisterSession.findUnique({
      where: { id: sessionId },
      include: {
        cashRegister: true,
        user: { select: { fullName: true, email: true } },
        documents: { select: { id: true, documentType: true, documentNumber: true } },
      },
    });

    if (!session) throw new NotFoundException('Sesión de caja no encontrada');

    return new Promise((resolve) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      doc.fontSize(16).font('Helvetica-Bold').text('FERREELECTRIC EL BOSQUE', { align: 'center' });
      doc.fontSize(12).font('Helvetica').text('REPORTE DE CIERRE DE CAJA Y ARQUEO', { align: 'center' });
      doc.moveDown();

      doc.fontSize(10);
      doc.text(`Caja: ${session.cashRegister.name} (${session.cashRegister.code})`);
      doc.text(`Cajero: ${session.user.fullName}`);
      doc.text(`Apertura: ${new Date(session.openedAt).toLocaleString()}`);
      doc.text(
        `Cierre: ${session.closedAt ? new Date(session.closedAt).toLocaleString() : 'ABIERTA'}`,
      );
      doc.text(`Documentos emitidos: ${session.documents.length}`);
      doc.moveDown();

      doc.font('Helvetica-Bold').text('DETALLE DE ARQUEO', { underline: true });
      doc.moveDown(0.5);
      doc.font('Helvetica');

      const rows = [
        ['Concepto', 'Esperado', 'Contado', 'Diferencia'],
        [
          'Efectivo Bs.',
          `Bs. ${Number(session.expectedCashBs).toFixed(2)}`,
          `Bs. ${Number(session.countedCashBs ?? 0).toFixed(2)}`,
          `Bs. ${(Number(session.countedCashBs ?? 0) - Number(session.expectedCashBs)).toFixed(2)}`,
        ],
        [
          'Punto de Venta Bs.',
          `Bs. ${Number(session.expectedPosBs).toFixed(2)}`,
          `Bs. ${Number(session.countedPosBs ?? 0).toFixed(2)}`,
          `Bs. ${(Number(session.countedPosBs ?? 0) - Number(session.expectedPosBs)).toFixed(2)}`,
        ],
        [
          'Pago Móvil Bs.',
          `Bs. ${Number(session.expectedPagoMovilBs).toFixed(2)}`,
          `Bs. ${Number(session.countedPagoMovilBs ?? 0).toFixed(2)}`,
          `Bs. ${(Number(session.countedPagoMovilBs ?? 0) - Number(session.expectedPagoMovilBs)).toFixed(2)}`,
        ],
        [
          'Transferencias Bs.',
          `Bs. ${Number(session.expectedTransferBs).toFixed(2)}`,
          `Bs. ${Number(session.countedTransferBs ?? 0).toFixed(2)}`,
          `Bs. ${(Number(session.countedTransferBs ?? 0) - Number(session.expectedTransferBs)).toFixed(2)}`,
        ],
        [
          'Efectivo USD',
          `$${Number(session.expectedCashUsd).toFixed(2)}`,
          `$${Number(session.countedCashUsd ?? 0).toFixed(2)}`,
          `$${(Number(session.countedCashUsd ?? 0) - Number(session.expectedCashUsd)).toFixed(2)}`,
        ],
        [
          'Zelle USD',
          `$${Number(session.expectedZelleUsd).toFixed(2)}`,
          `$${Number(session.countedZelleUsd ?? 0).toFixed(2)}`,
          `$${(Number(session.countedZelleUsd ?? 0) - Number(session.expectedZelleUsd)).toFixed(2)}`,
        ],
      ];

      rows.forEach((r, idx) => {
        const y = doc.y;
        doc.font(idx === 0 ? 'Helvetica-Bold' : 'Helvetica');
        doc.text(r[0], 40, y, { width: 150 });
        doc.text(r[1], 200, y, { width: 100, align: 'right' });
        doc.text(r[2], 310, y, { width: 100, align: 'right' });
        doc.text(r[3], 420, y, { width: 100, align: 'right' });
        doc.moveDown(0.4);
      });

      doc.moveDown();
      doc.font('Helvetica-Bold');
      doc.text(`Diferencia Total Bs.: Bs. ${Number(session.differenceBs ?? 0).toFixed(2)}`);
      doc.text(`Diferencia Total USD: $${Number(session.differenceUsd ?? 0).toFixed(2)}`);
      if (session.notes) {
        doc.moveDown(0.5);
        doc.font('Helvetica').text(`Observaciones: ${session.notes}`);
      }

      doc.end();
    });
  }
}
