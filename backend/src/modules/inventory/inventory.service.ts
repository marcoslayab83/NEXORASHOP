import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { KardexMovementType, KardexReason, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRateService: ExchangeRateService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listCategories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(name: string, description?: string) {
    const cleanName = name.trim();
    if (!cleanName) {
      throw new BadRequestException('El nombre de la categoría es obligatorio');
    }
    return this.prisma.category.upsert({
      where: { name: cleanName },
      update: { description, isActive: true },
      create: { name: cleanName, description },
    });
  }

  async listProducts(params: {
    search?: string;
    categoryId?: string;
    lowStockOnly?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = {};

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { sku: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (params.categoryId) {
      where.categoryId = params.categoryId;
    }

    const [activeRate, total, products] = await Promise.all([
      this.exchangeRateService.getActiveRate().catch(() => null),
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: { category: { select: { id: true, name: true } } },
        orderBy: { description: 'asc' },
        skip,
        take: limit,
      }),
    ]);

    const rate = activeRate ? Number(activeRate.rate) : 0;

    const mapped = products
      .filter((p) =>
        params.lowStockOnly ? Number(p.currentStock) <= Number(p.minStock) : true,
      )
      .map((p) => ({
        ...p,
        priceBs: rate > 0 ? round2(Number(p.priceUsd) * rate) : 0,
        exchangeRate: rate,
      }));

    return {
      data: mapped,
      meta: {
        total,
        page,
        limit,
        exchangeRate: rate,
      },
    };
  }

  async getProductById(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    return product;
  }

  async createProduct(dto: CreateProductDto, userId: string) {
    const sku = dto.sku.trim().toUpperCase();
    const existingSku = await this.prisma.product.findUnique({ where: { sku } });
    if (existingSku) {
      throw new ConflictException(`Ya existe un producto con el SKU ${sku}`);
    }

    if (dto.barcode) {
      const existingBarcode = await this.prisma.product.findUnique({
        where: { barcode: dto.barcode.trim() },
      });
      if (existingBarcode) {
        throw new ConflictException(`El código de barras ${dto.barcode} ya está registrado`);
      }
    }

    const priceUsd =
      dto.priceUsd !== undefined
        ? round2(dto.priceUsd)
        : round2(dto.unitCostUsd * (1 + dto.profitMarginPct / 100));

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku,
          barcode: dto.barcode?.trim() || null,
          description: dto.description.trim(),
          categoryId: dto.categoryId || null,
          unitOfMeasure: dto.unitOfMeasure,
          unitCostUsd: dto.unitCostUsd,
          profitMarginPct: dto.profitMarginPct,
          priceUsd,
          currentStock: dto.currentStock,
          minStock: dto.minStock,
          taxStatus: dto.taxStatus,
          isActive: dto.isActive ?? true,
        },
        include: { category: true },
      });

      if (dto.currentStock > 0) {
        await tx.kardexMovement.create({
          data: {
            productId: product.id,
            movementType: KardexMovementType.IN,
            reason: KardexReason.INITIAL_IMPORT,
            quantity: dto.currentStock,
            previousStock: 0,
            newStock: dto.currentStock,
            unitCostUsd: dto.unitCostUsd,
            notes: 'Stock inicial al crear producto',
            userId,
          },
        });
      }

      return product;
    });

    this.realtime.emitInventoryUpdated({ action: 'PRODUCT_CREATED', productId: created.id });
    return created;
  }

  async updateProduct(id: string, dto: UpdateProductDto) {
    const existing = await this.getProductById(id);

    const unitCostUsd = dto.unitCostUsd ?? Number(existing.unitCostUsd);
    const profitMarginPct = dto.profitMarginPct ?? Number(existing.profitMarginPct);
    const priceUsd =
      dto.priceUsd !== undefined
        ? round2(dto.priceUsd)
        : dto.unitCostUsd !== undefined || dto.profitMarginPct !== undefined
          ? round2(unitCostUsd * (1 + profitMarginPct / 100))
          : Number(existing.priceUsd);

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        barcode: dto.barcode !== undefined ? dto.barcode.trim() || null : undefined,
        description: dto.description?.trim(),
        categoryId: dto.categoryId,
        unitOfMeasure: dto.unitOfMeasure,
        unitCostUsd: dto.unitCostUsd,
        profitMarginPct: dto.profitMarginPct,
        priceUsd,
        minStock: dto.minStock,
        taxStatus: dto.taxStatus,
        isActive: dto.isActive,
      },
      include: { category: true },
    });

    this.realtime.emitInventoryUpdated({ action: 'PRODUCT_UPDATED', productId: updated.id });
    return updated;
  }

  async adjustStock(productId: string, dto: AdjustStockDto, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new NotFoundException('Producto no encontrado');
      }

      const previousStock = Number(product.currentStock);
      let newStock = previousStock;

      if (dto.movementType === KardexMovementType.IN) {
        newStock = previousStock + dto.quantity;
      } else if (dto.movementType === KardexMovementType.OUT) {
        if (previousStock < dto.quantity) {
          throw new BadRequestException(
            `Stock insuficiente. Disponible: ${previousStock}, solicitado: ${dto.quantity}`,
          );
        }
        newStock = previousStock - dto.quantity;
      } else {
        newStock = dto.quantity;
      }

      const updated = await tx.product.update({
        where: { id: productId },
        data: { currentStock: newStock },
      });

      const movement = await tx.kardexMovement.create({
        data: {
          productId,
          movementType: dto.movementType,
          reason: KardexReason.MANUAL_ADJUSTMENT,
          quantity: dto.quantity,
          previousStock,
          newStock,
          unitCostUsd: product.unitCostUsd,
          notes: dto.notes || 'Ajuste manual de inventario',
          userId,
        },
      });

      return { product: updated, movement };
    });

    this.realtime.emitInventoryUpdated({ action: 'STOCK_ADJUSTED', productId });
    return result;
  }

  async getKardex(productId?: string, limit = 50) {
    return this.prisma.kardexMovement.findMany({
      where: productId ? { productId } : undefined,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        product: { select: { id: true, sku: true, description: true, unitOfMeasure: true } },
        user: { select: { id: true, fullName: true } },
      },
    });
  }
}
