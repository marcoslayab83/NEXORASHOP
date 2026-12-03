import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';

export type CustomerImportAction = 'CREATE' | 'UPDATE' | 'ERROR';

export interface CustomerImportPreviewRow {
  rowNumber: number;
  action: CustomerImportAction;
  name: string;
  rif: string;
  phone: string | null;
  address: string | null;
  isSpecialTaxpayer: boolean;
  email: string | null;
  errorMessage?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && 'text' in val) return String(val.text).trim();
  if (typeof val === 'object' && 'result' in val) return String(val.result ?? '').trim();
  return String(val).trim();
}

function parseBooleanCell(val: ExcelJS.CellValue): boolean {
  const raw = cellText(val).toUpperCase();
  return ['SI', 'SÍ', 'YES', 'TRUE', '1', 'X'].includes(raw);
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_');
}

@Injectable()
export class CustomersBulkImportService {
  constructor(private readonly prisma: PrismaService) {}

  async generateTemplateBuffer(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Clientes');

    sheet.columns = [
      { header: 'nombre', key: 'nombre', width: 34 },
      { header: 'rif', key: 'rif', width: 18 },
      { header: 'telefono', key: 'telefono', width: 18 },
      { header: 'direccion', key: 'direccion', width: 40 },
      { header: 'contribuyente_especial', key: 'contribuyente_especial', width: 22 },
      { header: 'correo', key: 'correo', width: 28 },
    ];

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };

    sheet.addRow({
      nombre: 'Constructora El Bosque C.A.',
      rif: 'J-40123456-7',
      telefono: '0414-1234567',
      direccion: 'Av. Principal El Bosque, Caracas',
      contribuyente_especial: 'SI',
      correo: 'compras@elbosque.com',
    });

    sheet.addRow({
      nombre: 'Carlos Alberto Pérez',
      rif: 'V-18456789-0',
      telefono: '0412-9876543',
      direccion: 'Urb. Los Palos Grandes',
      contribuyente_especial: 'NO',
      correo: '',
    });

    const instructions = workbook.addWorksheet('Instrucciones');
    instructions.addRows([
      ['Plantilla de Carga Masiva de Clientes - NEXORASHOP'],
      [''],
      ['Reglas de columnas:'],
      ['- nombre: Obligatorio. Nombre completo o razón social del cliente.'],
      ['- rif: Obligatorio y único (ej. J-40123456-7 o V-18456789-0). Si ya existe en el sistema, actualizará los datos del cliente.'],
      ['- telefono: Opcional. Número de contacto o WhatsApp.'],
      ['- direccion: Opcional. Dirección fiscal o de entrega.'],
      ['- contribuyente_especial: Opcional (SI / NO). Por defecto NO.'],
      ['- correo: Opcional. Correo electrónico válido.'],
    ]);

    const rawBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(rawBuffer);
  }

  private async parseAndValidate(file: Express.Multer.File) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('Debe adjuntar un archivo Excel (.xlsx)');
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(file.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    } catch {
      throw new BadRequestException(
        'No se pudo leer el archivo. Asegúrate de subir un Excel válido (.xlsx).',
      );
    }

    const sheet = workbook.getWorksheet('Clientes') || workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('El archivo Excel no contiene hojas');
    }

    const headerRow = sheet.getRow(1);
    const colIndex: Record<string, number> = {};
    headerRow.eachCell((cell, colNumber) => {
      const key = normalizeHeader(cellText(cell.value));
      if (key) colIndex[key] = colNumber;
    });

    const nameCol = colIndex['nombre'] ?? colIndex['name'] ?? colIndex['razon_social'];
    const rifCol = colIndex['rif'] ?? colIndex['cedula'] ?? colIndex['documento'];
    const phoneCol = colIndex['telefono'] ?? colIndex['phone'] ?? colIndex['celular'];
    const addressCol = colIndex['direccion'] ?? colIndex['address'];
    const specialCol =
      colIndex['contribuyente_especial'] ?? colIndex['especial'] ?? colIndex['is_special_taxpayer'];
    const emailCol = colIndex['correo'] ?? colIndex['email'];

    if (!nameCol || !rifCol) {
      throw new BadRequestException(
        'La plantilla debe incluir las columnas obligatorias "nombre" y "rif" en la primera fila.',
      );
    }

    const existingCustomers = await this.prisma.customer.findMany({
      select: { rif: true },
    });
    const existingRifs = new Set(existingCustomers.map((c) => c.rif.toUpperCase()));
    const seenInFile = new Set<string>();

    const rows: CustomerImportPreviewRow[] = [];

    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const name = cellText(row.getCell(nameCol).value);
      const rifRaw = cellText(row.getCell(rifCol).value).toUpperCase();
      const phone = phoneCol ? cellText(row.getCell(phoneCol).value) || null : null;
      const address = addressCol ? cellText(row.getCell(addressCol).value) || null : null;
      const isSpecialTaxpayer = specialCol ? parseBooleanCell(row.getCell(specialCol).value) : false;
      const email = emailCol ? cellText(row.getCell(emailCol).value) || null : null;

      // Saltar filas completamente vacías
      if (!name && !rifRaw && !phone && !address && !email) {
        continue;
      }

      const errors: string[] = [];
      if (!name) errors.push('El nombre es obligatorio');
      if (!rifRaw) errors.push('El RIF/Cédula es obligatorio');
      if (rifRaw && seenInFile.has(rifRaw)) {
        errors.push(`RIF duplicado dentro del archivo (${rifRaw})`);
      }
      if (email && !EMAIL_REGEX.test(email)) {
        errors.push(`Correo inválido (${email})`);
      }

      if (rifRaw) seenInFile.add(rifRaw);

      if (errors.length > 0) {
        rows.push({
          rowNumber: r,
          action: 'ERROR',
          name,
          rif: rifRaw,
          phone,
          address,
          isSpecialTaxpayer,
          email,
          errorMessage: errors.join('; '),
        });
        continue;
      }

      rows.push({
        rowNumber: r,
        action: existingRifs.has(rifRaw) ? 'UPDATE' : 'CREATE',
        name,
        rif: rifRaw,
        phone,
        address,
        isSpecialTaxpayer,
        email,
      });
    }

    if (rows.length === 0) {
      throw new BadRequestException('El archivo no contiene filas de clientes para procesar');
    }

    return rows;
  }

  async previewFile(file: Express.Multer.File) {
    const rows = await this.parseAndValidate(file);
    const toCreate = rows.filter((r) => r.action === 'CREATE').length;
    const toUpdate = rows.filter((r) => r.action === 'UPDATE').length;
    const errorsCount = rows.filter((r) => r.action === 'ERROR').length;

    return {
      totalRows: rows.length,
      validRows: toCreate + toUpdate,
      toCreate,
      toUpdate,
      errorsCount,
      rows,
    };
  }

  async commitFile(file: Express.Multer.File) {
    const rows = await this.parseAndValidate(file);
    const validRows = rows.filter((r) => r.action !== 'ERROR');
    const errorRows = rows.filter((r) => r.action === 'ERROR');

    if (validRows.length === 0) {
      throw new BadRequestException('No hay filas válidas para importar');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const row of validRows) {
        await tx.customer.upsert({
          where: { rif: row.rif },
          create: {
            name: row.name,
            rif: row.rif,
            phone: row.phone,
            address: row.address,
            isSpecialTaxpayer: row.isSpecialTaxpayer,
            email: row.email,
          },
          update: {
            name: row.name,
            phone: row.phone,
            address: row.address,
            isSpecialTaxpayer: row.isSpecialTaxpayer,
            email: row.email,
          },
        });
      }
    });

    return {
      createdCount: validRows.filter((r) => r.action === 'CREATE').length,
      updatedCount: validRows.filter((r) => r.action === 'UPDATE').length,
      skippedErrorsCount: errorRows.length,
      errors: errorRows.map((r) => ({
        rowNumber: r.rowNumber,
        rif: r.rif,
        errorMessage: r.errorMessage,
      })),
    };
  }
}
