import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ImportBatchStatus,
  ImportRowAction,
  KardexMovementType,
  KardexReason,
  TaxStatus,
  UnitOfMeasure,
} from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { Readable } from 'stream';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

interface ParsedInventoryRow {
  rowNumber: number;
  sku: string;
  barcode: string | null;
  description: string;
  categoryName: string | null;
  unitOfMeasure: UnitOfMeasure;
  unitCostUsd: number;
  profitMarginPct: number;
  priceUsd: number;
  stock: number;
  minStock: number;
  taxStatus: TaxStatus;
}

const VALID_UNITS = new Set<string>(Object.values(UnitOfMeasure));
const VALID_TAX = new Set<string>(Object.values(TaxStatus));

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && 'text' in val) return String(val.text).trim();
  if (typeof val === 'object' && 'result' in val) return String(val.result ?? '').trim();
  return String(val).trim();
}

function parseNumericCell(val: ExcelJS.CellValue): number | null {
  const raw = cellText(val).replace(',', '.');
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

@Injectable()
export class BulkImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async generateTemplateBuffer(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Inventario');

    sheet.columns = [
      { header: 'sku', key: 'sku', width: 18 },
      { header: 'codigo_barras', key: 'codigo_barras', width: 20 },
      { header: 'descripcion', key: 'descripcion', width: 42 },
      { header: 'categoria', key: 'categoria', width: 22 },
      { header: 'unidad_medida', key: 'unidad_medida', width: 16 },
      { header: 'costo_usd', key: 'costo_usd', width: 14 },
      { header: 'margen_pct', key: 'margen_pct', width: 14 },
      { header: 'precio_usd', key: 'precio_usd', width: 14 },
      { header: 'stock', key: 'stock', width: 14 },
      { header: 'stock_minimo', key: 'stock_minimo', width: 14 },
      { header: 'condicion_fiscal', key: 'condicion_fiscal', width: 18 },
    ];

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };

    sheet.addRow({
      sku: 'ELEC-TOM-110',
      codigo_barras: '7591234000099',
      descripcion: 'Tomacorriente Doble Polarizado 15A',
      categoria: 'Material Eléctrico',
      unidad_medida: 'UNIDAD',
      costo_usd: 2.1,
      margen_pct: 40,
      precio_usd: 2.94,
      stock: 50,
      stock_minimo: 10,
      condicion_fiscal: 'GRAVADO_16',
    });

    sheet.addRow({
      sku: 'PLOM-PEG-250',
      codigo_barras: '',
      descripcion: 'Pegamento PVC 250cc Alta Presión',
      categoria: 'Plomería',
      unidad_medida: 'UNIDAD',
      costo_usd: 4.5,
      margen_pct: 35,
      precio_usd: 6.08,
      stock: 20,
      stock_minimo: 5,
      condicion_fiscal: 'EXENTO',
    });

    const instructions = workbook.addWorksheet('Instrucciones');
    instructions.addRows([
      ['Plantilla de Carga Masiva - NEXORASHOP (Ferreelectric El Bosque)'],
      [''],
      ['Reglas de columnas:'],
      ['- sku: Obligatorio y único. Si ya existe en el sistema, actualizará costo, margen, precio y stock.'],
      ['- codigo_barras: Opcional, pero debe ser único si se indica.'],
      ['- descripcion: Obligatorio.'],
      ['- categoria: Opcional. Si no existe, se creará automáticamente.'],
      ['- unidad_medida: Valores permitidos -> UNIDAD, METRO, KG, CAJA.'],
      ['- costo_usd, margen_pct, precio_usd, stock, stock_minimo: Valores numéricos >= 0.'],
      ['- condicion_fiscal: Obligatorio -> EXENTO o GRAVADO_16.'],
    ]);

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async previewFile(file: Express.Multer.File, userId: string) {
    if (!file) {
      throw new BadRequestException('Debe adjuntar un archivo .xlsx o .csv');
    }

    const workbook = new ExcelJS.Workbook();
    const ext = file.originalname.toLowerCase().split('.').pop();

    try {
      if (ext === 'csv') {
        await workbook.csv.read(Readable.from(file.buffer));
      } else if (ext === 'xlsx') {
        await workbook.xlsx.load(file.buffer as unknown as ArrayBuffer);
      } else {
        throw new BadRequestException('Formato no soportado. Use .xlsx o .csv');
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('No se pudo leer el archivo. Verifique que sea un Excel/CSV válido.');
    }

    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new BadRequestException('El archivo no contiene filas de datos para importar');
    }

    const existingProducts = await this.prisma.product.findMany({
      select: { id: true, sku: true, barcode: true },
    });
    const skuMap = new Map(existingProducts.map((p) => [p.sku.toUpperCase(), p]));
    const barcodeMap = new Map(
      existingProducts.filter((p) => p.barcode).map((p) => [p.barcode as string, p]),
    );

    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();

    const batchItems: Array<{
      rowNumber: number;
      sku: string | null;
      productId: string | null;
      action: ImportRowAction;
      errorMessage: string | null;
      rawPayload: ParsedInventoryRow | Record<string, unknown>;
    }> = [];

    let createdCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx++) {
      const row = sheet.getRow(rowIdx);
      const values = [
        cellText(row.getCell(1).value),
        cellText(row.getCell(2).value),
        cellText(row.getCell(3).value),
        cellText(row.getCell(4).value),
        cellText(row.getCell(5).value),
        cellText(row.getCell(6).value),
        cellText(row.getCell(7).value),
        cellText(row.getCell(8).value),
        cellText(row.getCell(9).value),
        cellText(row.getCell(10).value),
        cellText(row.getCell(11).value),
      ];

      // Ignorar filas completamente vacías
      if (values.every((v) => v === '')) {
        continue;
      }

      const sku = values[0].toUpperCase();
      const barcode = values[1] || null;
      const description = values[2];
      const categoryName = values[3] || null;
      const unitRaw = (values[4] || 'UNIDAD').toUpperCase();
      const costNum = parseNumericCell(row.getCell(6).value);
      const marginNum = parseNumericCell(row.getCell(7).value) ?? 0;
      const priceNum = parseNumericCell(row.getCell(8).value);
      const stockNum = parseNumericCell(row.getCell(9).value);
      const minStockNum = parseNumericCell(row.getCell(10).value) ?? 0;
      const taxRaw = values[10].toUpperCase();

      const errors: string[] = [];

      if (!sku) errors.push('SKU faltante');
      if (!description) errors.push('Descripción faltante');

      if (sku) {
        if (seenSkus.has(sku)) errors.push(`SKU duplicado en el archivo (${sku})`);
        seenSkus.add(sku);
      }

      if (barcode) {
        if (seenBarcodes.has(barcode)) {
          errors.push(`Código de barras duplicado en el archivo (${barcode})`);
        }
        seenBarcodes.add(barcode);
        const owner = barcodeMap.get(barcode);
        if (owner && owner.sku.toUpperCase() !== sku) {
          errors.push(`Código de barras ya asignado al SKU ${owner.sku}`);
        }
      }

      if (!VALID_UNITS.has(unitRaw)) {
        errors.push(`Unidad inválida (${unitRaw}). Use: UNIDAD, METRO, KG o CAJA`);
      }

      if (costNum === null || costNum < 0) errors.push('Costo USD inválido');
      if (marginNum < 0) errors.push('Margen % inválido');
      if (priceNum !== null && priceNum < 0) errors.push('Precio USD inválido');
      if (stockNum === null || stockNum < 0) errors.push('Stock inválido');
      if (minStockNum < 0) errors.push('Stock mínimo inválido');

      if (!taxRaw || !VALID_TAX.has(taxRaw)) {
        errors.push('Condición fiscal obligatoria (EXENTO o GRAVADO_16)');
      }

      const existing = sku ? skuMap.get(sku) : undefined;

      if (errors.length > 0) {
        errorCount++;
        batchItems.push({
          rowNumber: rowIdx,
          sku: sku || null,
          productId: existing?.id || null,
          action: ImportRowAction.ERROR,
          errorMessage: errors.join(' | '),
          rawPayload: {
            rowNumber: rowIdx,
            sku,
            barcode,
            description,
            categoryName,
            unitOfMeasure: unitRaw,
            unitCostUsd: costNum,
            profitMarginPct: marginNum,
            priceUsd: priceNum,
            stock: stockNum,
            minStock: minStockNum,
            taxStatus: taxRaw,
          },
        });
        continue;
      }

      const computedPrice =
        priceNum !== null
          ? round2(priceNum)
          : round2((costNum as number) * (1 + marginNum / 100));

      const action = existing ? ImportRowAction.UPDATE : ImportRowAction.CREATE;
      if (action === ImportRowAction.CREATE) createdCount++;
      else updatedCount++;

      batchItems.push({
        rowNumber: rowIdx,
        sku,
        productId: existing?.id || null,
        action,
        errorMessage: null,
        rawPayload: {
          rowNumber: rowIdx,
          sku,
          barcode,
          description,
          categoryName,
          unitOfMeasure: unitRaw as UnitOfMeasure,
          unitCostUsd: round2(costNum as number),
          profitMarginPct: round2(marginNum),
          priceUsd: computedPrice,
          stock: stockNum as number,
          minStock: minStockNum,
          taxStatus: taxRaw as TaxStatus,
        },
      });
    }

    if (batchItems.length === 0) {
      throw new BadRequestException('No se encontraron filas con contenido en el archivo');
    }

    const batch = await this.prisma.importBatch.create({
      data: {
        fileName: file.originalname,
        totalRows: batchItems.length,
        createdCount,
        updatedCount,
        errorCount,
        status: ImportBatchStatus.PENDING_PREVIEW,
        uploadedById: userId,
        rows: {
          create: batchItems.map((item) => ({
            rowNumber: item.rowNumber,
            sku: item.sku,
            productId: item.productId,
            action: item.action,
            errorMessage: item.errorMessage,
            rawPayload: item.rawPayload as object,
          })),
        },
      },
      include: {
        rows: {
          orderBy: { rowNumber: 'asc' },
        },
      },
    });

    return batch;
  }

  async commitBatch(batchId: string, userId: string) {
    const batch = await this.prisma.importBatch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });

    if (!batch) {
      throw new NotFoundException('Lote de importación no encontrado');
    }

    if (batch.status !== ImportBatchStatus.PENDING_PREVIEW) {
      throw new BadRequestException('Este lote ya fue procesado anteriormente');
    }

    const validRows = batch.rows.filter(
      (r) => r.action === ImportRowAction.CREATE || r.action === ImportRowAction.UPDATE,
    );

    if (validRows.length === 0) {
      throw new BadRequestException('El lote no tiene filas válidas para importar');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const categoryCache = new Map<string, string>();
      const existingCats = await tx.category.findMany();
      for (const c of existingCats) {
        categoryCache.set(c.name.toLowerCase(), c.id);
      }

      let committedCreated = 0;
      let committedUpdated = 0;

      for (const row of validRows) {
        const payload = row.rawPayload as unknown as ParsedInventoryRow;
        let categoryId: string | null = null;

        if (payload.categoryName) {
          const key = payload.categoryName.toLowerCase();
          if (categoryCache.has(key)) {
            categoryId = categoryCache.get(key) as string;
          } else {
            const newCat = await tx.category.create({
              data: { name: payload.categoryName },
            });
            categoryCache.set(key, newCat.id);
            categoryId = newCat.id;
          }
        }

        if (row.action === ImportRowAction.CREATE) {
          const createdProduct = await tx.product.create({
            data: {
              sku: payload.sku,
              barcode: payload.barcode,
              description: payload.description,
              categoryId,
              unitOfMeasure: payload.unitOfMeasure,
              unitCostUsd: payload.unitCostUsd,
              profitMarginPct: payload.profitMarginPct,
              priceUsd: payload.priceUsd,
              currentStock: payload.stock,
              minStock: payload.minStock,
              taxStatus: payload.taxStatus,
            },
          });

          if (payload.stock > 0) {
            await tx.kardexMovement.create({
              data: {
                productId: createdProduct.id,
                movementType: KardexMovementType.IN,
                reason: KardexReason.INITIAL_IMPORT,
                quantity: payload.stock,
                previousStock: 0,
                newStock: payload.stock,
                unitCostUsd: payload.unitCostUsd,
                notes: `Carga masiva Excel (${batch.fileName})`,
                importBatchId: batch.id,
                userId,
              },
            });
          }

          await tx.importBatchItem.update({
            where: { id: row.id },
            data: { productId: createdProduct.id },
          });

          committedCreated++;
        } else if (row.action === ImportRowAction.UPDATE && row.productId) {
          const existing = await tx.product.findUnique({
            where: { id: row.productId },
          });
          if (!existing) continue;

          const prevStock = Number(existing.currentStock);
          const nextStock = payload.stock;

          await tx.product.update({
            where: { id: existing.id },
            data: {
              barcode: payload.barcode,
              description: payload.description,
              categoryId: categoryId ?? existing.categoryId,
              unitOfMeasure: payload.unitOfMeasure,
              unitCostUsd: payload.unitCostUsd,
              profitMarginPct: payload.profitMarginPct,
              priceUsd: payload.priceUsd,
              currentStock: nextStock,
              minStock: payload.minStock,
              taxStatus: payload.taxStatus,
            },
          });

          if (prevStock !== nextStock) {
            const diff = Math.abs(nextStock - prevStock);
            await tx.kardexMovement.create({
              data: {
                productId: existing.id,
                movementType:
                  nextStock > prevStock
                    ? KardexMovementType.IN
                    : KardexMovementType.OUT,
                reason: KardexReason.BULK_UPDATE,
                quantity: diff,
                previousStock: prevStock,
                newStock: nextStock,
                unitCostUsd: payload.unitCostUsd,
                notes: `Actualización masiva Excel (${batch.fileName})`,
                importBatchId: batch.id,
                userId,
              },
            });
          }

          committedUpdated++;
        }
      }

      const finalStatus =
        batch.errorCount > 0
          ? ImportBatchStatus.COMPLETED_WITH_ERRORS
          : ImportBatchStatus.COMPLETED;

      return tx.importBatch.update({
        where: { id: batch.id },
        data: {
          createdCount: committedCreated,
          updatedCount: committedUpdated,
          status: finalStatus,
          completedAt: new Date(),
        },
        include: {
          uploadedBy: { select: { id: true, fullName: true } },
        },
      });
    });

    this.realtime.emitInventoryUpdated({
      action: 'BULK_IMPORT_COMMITTED',
      count: result.createdCount + result.updatedCount,
    });

    return result;
  }

  async listBatches(limit = 20) {
    return this.prisma.importBatch.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });
  }
}
