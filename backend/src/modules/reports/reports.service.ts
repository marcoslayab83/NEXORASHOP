import { Injectable } from '@nestjs/common';
import { DocumentType } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import * as PDFDocument from 'pdfkit';
import { round2 } from '../../common/sequence.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';

export interface SeniatBookRow {
  opNumber: number;
  date: string;
  type: 'FAC' | 'NC' | 'ND';
  controlNumber: string;
  invoiceNumber: string;
  ndNumber: string;
  ncNumber: string;
  retentionNumber: string;
  affectedInvoice: string;
  customerName: string;
  rif: string;
  isSpecialTaxpayer: 'SÍ' | 'NO';
  transactionType: string;
  totalWithVat: number;
  exemptSales: number;
  taxableBase: number;
  taxRatePct: number;
  vat: number;
  retainedVat: number;
  reimbursableExpenses: number;
  igtfCollected: number;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {}

  private getMonthRange(year: number, month: number) {
    const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return { start, end };
  }

  async getSeniatSalesBook(year: number, month: number) {
    const { start, end } = this.getMonthRange(year, month);

    const docs = await this.prisma.commercialDocument.findMany({
      where: {
        documentType: { in: [DocumentType.FAC, DocumentType.NC, DocumentType.ND] },
        issuedAt: { gte: start, lte: end },
      },
      orderBy: { issuedAt: 'asc' },
      include: {
        customer: true,
        affectedDocument: { select: { documentNumber: true } },
      },
    });

    const rows: SeniatBookRow[] = docs.map((d, idx) => {
      const totalWithVat = round2(
        Number(d.exemptSubtotalBs) + Number(d.taxableBaseBs) + Number(d.taxAmountBs),
      );
      return {
        opNumber: idx + 1,
        date: new Date(d.issuedAt).toISOString().slice(0, 10),
        type: d.documentType as 'FAC' | 'NC' | 'ND',
        controlNumber: d.controlNumber || '',
        invoiceNumber: d.documentType === 'FAC' ? d.documentNumber : '',
        ndNumber: d.documentType === 'ND' ? d.documentNumber : '',
        ncNumber: d.documentType === 'NC' ? d.documentNumber : '',
        retentionNumber: d.retentionNumber || '',
        affectedInvoice: d.affectedDocument?.documentNumber || '',
        customerName: d.customer.name,
        rif: d.customer.rif,
        isSpecialTaxpayer: d.customer.isSpecialTaxpayer ? 'SÍ' : 'NO',
        transactionType: d.transactionType === '03' ? '03 Registro' : '01 Registro',
        totalWithVat,
        exemptSales: round2(Number(d.exemptSubtotalBs)),
        taxableBase: round2(Number(d.taxableBaseBs)),
        taxRatePct: Number(d.taxRatePct),
        vat: round2(Number(d.taxAmountBs)),
        retainedVat: round2(Number(d.retainedTaxBs)),
        reimbursableExpenses: round2(Number(d.reimbursableExpensesBs)),
        igtfCollected: round2(Number(d.igtfAmountBs)),
      };
    });

    const sumTaxableBase = round2(rows.reduce((a, r) => a + r.taxableBase, 0));
    const sumVat = round2(rows.reduce((a, r) => a + r.vat, 0));
    const sumExempt = round2(rows.reduce((a, r) => a + r.exemptSales, 0));
    const sumTotalWithVat = round2(rows.reduce((a, r) => a + r.totalWithVat, 0));
    const sumRetainedVat = round2(rows.reduce((a, r) => a + r.retainedVat, 0));
    const sumIgtf = round2(rows.reduce((a, r) => a + r.igtfCollected, 0));

    return {
      year,
      month,
      rows,
      summary: {
        ventasInternasAlicuotaGeneralBase: sumTaxableBase,
        ventasInternasAlicuotaGeneralDebito: sumVat,
        totalVentasYDebitosFiscalesBase: sumTaxableBase,
        totalVentasYDebitosFiscalesDebito: sumVat,
        totalVentasExentas: sumExempt,
        totalesGenerales: sumTotalWithVat,
        totalIvaRetenidoComprador: sumRetainedVat,
        totalIgtfCobrado: sumIgtf,
      },
    };
  }

  async exportSeniatExcel(year: number, month: number): Promise<Buffer> {
    const book = await this.getSeniatSalesBook(year, month);
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet(`Libro Ventas ${month}-${year}`);

    sheet.addRow([`FERREELECTRIC EL BOSQUE - LIBRO DE VENTAS (${month}/${year})`]);
    sheet.getRow(1).font = { bold: true, size: 13 };
    sheet.addRow([]);

    const headers = [
      'N° Op.',
      'Fecha del Documento',
      'Tipo (FAC/NC/ND)',
      'N° de Control',
      'N° de Factura',
      'N° de ND',
      'N° de NC',
      'N° de Retención',
      'Factura Afectada',
      'Cliente o Razón Social',
      'RIF',
      'Contrib. Especial (SÍ/NO)',
      'Tipo de Transacción (01 Registro / 03 Registro)',
      'Total Ventas más el IVA',
      'Ventas Exentas',
      'Base Imponible',
      '%',
      'IVA',
      'IVA Retenido',
      'Gastos Reembolsables',
      'IGTF Cobrado',
    ];

    const headerRow = sheet.addRow(headers);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };

    for (const r of book.rows) {
      sheet.addRow([
        r.opNumber,
        r.date,
        r.type,
        r.controlNumber,
        r.invoiceNumber,
        r.ndNumber,
        r.ncNumber,
        r.retentionNumber,
        r.affectedInvoice,
        r.customerName,
        r.rif,
        r.isSpecialTaxpayer,
        r.transactionType,
        r.totalWithVat,
        r.exemptSales,
        r.taxableBase,
        r.taxRatePct,
        r.vat,
        r.retainedVat,
        r.reimbursableExpenses,
        r.igtfCollected,
      ]);
    }

    sheet.addRow([]);
    const s = book.summary;
    const sumTitle = sheet.addRow(['RESUMEN GENERAL', '', 'Base Imponible', 'Débito Fiscal (16%)']);
    sumTitle.font = { bold: true };
    sheet.addRow([
      'Ventas Internas afectadas sólo en alícuota General',
      '',
      s.ventasInternasAlicuotaGeneralBase,
      s.ventasInternasAlicuotaGeneralDebito,
    ]);
    sheet.addRow([
      'Total Ventas y Débitos Fiscales',
      '',
      s.totalVentasYDebitosFiscalesBase,
      s.totalVentasYDebitosFiscalesDebito,
    ]);
    sheet.addRow(['Total Ventas Exentas', '', s.totalVentasExentas, 0]);
    sheet.addRow(['Totales Generales (Ventas + IVA)', '', s.totalesGenerales, s.totalIgtfCobrado]);
    sheet.addRow(['Total IVA Retenido por el Comprador', '', 0, s.totalIvaRetenidoComprador]);

    sheet.columns.forEach((col) => {
      col.width = 18;
    });

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  async exportSeniatPdf(year: number, month: number): Promise<Buffer> {
    const book = await this.getSeniatSalesBook(year, month);
    return new Promise((resolve) => {
      const doc = new PDFDocument({ margin: 24, size: 'LEGAL', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      doc.fontSize(13).font('Helvetica-Bold').text('FERREELECTRIC EL BOSQUE - LIBRO DE VENTAS SENIAT', {
        align: 'center',
      });
      doc.fontSize(9).font('Helvetica').text(`Período: ${String(month).padStart(2, '0')}/${year}`, {
        align: 'center',
      });
      doc.moveDown(0.8);

      doc.fontSize(7).font('Helvetica-Bold');
      doc.text(
        'Op | Fecha | Tipo | Control | Factura | NC | Fact.Afec | Cliente | RIF | CE | Trans | Total+IVA | Exento | Base Imp. | % | IVA | Retenido | IGTF',
      );
      doc.moveDown(0.3);
      doc.font('Helvetica');

      for (const r of book.rows) {
        doc.text(
          `${r.opNumber} | ${r.date} | ${r.type} | ${r.controlNumber} | ${r.invoiceNumber || '-'} | ${r.ncNumber || '-'} | ${r.affectedInvoice || '-'} | ${r.customerName.slice(0, 22)} | ${r.rif} | ${r.isSpecialTaxpayer} | ${r.transactionType.slice(0, 2)} | ${r.totalWithVat.toFixed(2)} | ${r.exemptSales.toFixed(2)} | ${r.taxableBase.toFixed(2)} | ${r.taxRatePct}% | ${r.vat.toFixed(2)} | ${r.retainedVat.toFixed(2)} | ${r.igtfCollected.toFixed(2)}`,
        );
      }

      doc.moveDown(1);
      const s = book.summary;
      doc.fontSize(9).font('Helvetica-Bold').text('RESUMEN GENERAL');
      doc.fontSize(8).font('Helvetica');
      doc.text(
        `Ventas Internas Alícuota General -> Base: Bs. ${s.ventasInternasAlicuotaGeneralBase.toFixed(2)} | Débito Fiscal 16%: Bs. ${s.ventasInternasAlicuotaGeneralDebito.toFixed(2)}`,
      );
      doc.text(
        `Total Ventas y Débitos Fiscales -> Base: Bs. ${s.totalVentasYDebitosFiscalesBase.toFixed(2)} | Débito: Bs. ${s.totalVentasYDebitosFiscalesDebito.toFixed(2)}`,
      );
      doc.text(`Total Ventas Exentas -> Bs. ${s.totalVentasExentas.toFixed(2)}`);
      doc.text(`Totales Generales -> Bs. ${s.totalesGenerales.toFixed(2)} (IGTF Cobrado: Bs. ${s.totalIgtfCobrado.toFixed(2)})`);
      doc.text(`Total IVA Retenido por el Comprador -> Bs. ${s.totalIvaRetenidoComprador.toFixed(2)}`);

      doc.end();
    });
  }

  async getIncomeStatement(year: number, month: number) {
    const { start, end } = this.getMonthRange(year, month);

    const [docs, expenses] = await Promise.all([
      this.prisma.commercialDocument.findMany({
        where: {
          documentType: { in: [DocumentType.FAC, DocumentType.NC] },
          issuedAt: { gte: start, lte: end },
        },
        include: { items: true },
      }),
      this.prisma.operatingExpense.findMany({
        where: { expenseDate: { gte: start, lte: end } },
        orderBy: { expenseDate: 'desc' },
      }),
    ]);

    let grossSalesUsd = 0;
    let creditNotesUsd = 0;
    let costOfSalesUsd = 0;

    for (const d of docs) {
      const netDocUsd = Number(d.exemptSubtotalUsd) + Number(d.taxableBaseUsd);
      if (d.documentType === DocumentType.FAC) {
        grossSalesUsd += netDocUsd;
        for (const item of d.items) {
          costOfSalesUsd += Number(item.quantity) * Number(item.unitCostUsdSnapshot);
        }
      } else if (d.documentType === DocumentType.NC) {
        creditNotesUsd += Math.abs(netDocUsd);
        for (const item of d.items) {
          costOfSalesUsd -= Math.abs(Number(item.quantity)) * Number(item.unitCostUsdSnapshot);
        }
      }
    }

    const netSalesUsd = round2(grossSalesUsd - creditNotesUsd);
    const roundedCostUsd = round2(costOfSalesUsd);
    const grossProfitUsd = round2(netSalesUsd - roundedCostUsd);
    const operatingExpensesUsd = round2(
      expenses.reduce((acc, e) => acc + Number(e.amountUsd), 0),
    );
    const netProfitUsd = round2(grossProfitUsd - operatingExpensesUsd);

    return {
      year,
      month,
      grossSalesUsd: round2(grossSalesUsd),
      creditNotesUsd: round2(creditNotesUsd),
      netSalesUsd,
      costOfSalesUsd: roundedCostUsd,
      grossProfitUsd,
      operatingExpensesUsd,
      netProfitUsd,
      expenses,
    };
  }

  async createExpense(
    data: { description: string; category: string; amountUsd: number; expenseDate?: string },
    userId: string,
  ) {
    const activeRate = await this.exchangeRateService.getActiveRate();
    const rate = Number(activeRate.rate);
    return this.prisma.operatingExpense.create({
      data: {
        description: data.description.trim(),
        category: data.category.trim(),
        amountUsd: round2(data.amountUsd),
        amountBs: round2(data.amountUsd * rate),
        exchangeRate: rate,
        expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
        userId,
      },
    });
  }
}
