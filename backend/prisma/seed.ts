import { PrismaClient, UserRole, TaxStatus, UnitOfMeasure } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Admin2026*', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@ferreelectric.com' },
    update: {},
    create: {
      email: 'admin@ferreelectric.com',
      passwordHash,
      fullName: 'Administrador Ferreelectric El Bosque',
      role: UserRole.ADMIN,
    },
  });

  const existingRate = await prisma.exchangeRate.findFirst({
    where: { isActive: true },
  });

  if (!existingRate) {
    await prisma.exchangeRate.create({
      data: {
        rate: 52.5,
        source: 'BCV',
        isActive: true,
        createdById: admin.id,
      },
    });
  }

  await prisma.cashRegister.upsert({
    where: { code: 'CAJA-01' },
    update: {},
    create: {
      code: 'CAJA-01',
      name: 'Caja Principal - El Bosque',
    },
  });

  const counters = [
    { key: 'FAC_NUMBER', prefix: 'FAC-', padding: 6 },
    { key: 'FAC_CONTROL', prefix: '00-', padding: 8 },
    { key: 'NE_NUMBER', prefix: 'NE-', padding: 6 },
    { key: 'NC_NUMBER', prefix: 'NC-', padding: 6 },
    { key: 'ND_NUMBER', prefix: 'ND-', padding: 6 },
    { key: 'COT_NUMBER', prefix: 'COT-', padding: 6 },
  ];

  for (const c of counters) {
    await prisma.sequenceCounter.upsert({
      where: { key: c.key },
      update: {},
      create: c,
    });
  }

  const catElectric = await prisma.category.upsert({
    where: { name: 'Material Eléctrico' },
    update: {},
    create: { name: 'Material Eléctrico', description: 'Cables, brekers, tomas e iluminación' },
  });

  const catTools = await prisma.category.upsert({
    where: { name: 'Herramientas' },
    update: {},
    create: { name: 'Herramientas', description: 'Herramientas manuales y eléctricas' },
  });

  const catPlumbing = await prisma.category.upsert({
    where: { name: 'Plomería' },
    update: {},
    create: { name: 'Plomería', description: 'Tuberías PVC, conexiones y grifería' },
  });

  const sampleProducts = [
    {
      sku: 'ELEC-CAB-12',
      barcode: '7591234000011',
      description: 'Cable THHN #12 AWG Cobre 100% (Por Metro)',
      categoryId: catElectric.id,
      unitOfMeasure: UnitOfMeasure.METRO,
      unitCostUsd: 0.65,
      profitMarginPct: 40,
      priceUsd: 0.91,
      currentStock: 500,
      minStock: 100,
      taxStatus: TaxStatus.GRAVADO_16,
    },
    {
      sku: 'HERR-MAR-16',
      barcode: '7591234000028',
      description: 'Martillo de Uña 16 oz Mango Fibra de Vidrio',
      categoryId: catTools.id,
      unitOfMeasure: UnitOfMeasure.UNIDAD,
      unitCostUsd: 6.5,
      profitMarginPct: 45,
      priceUsd: 9.43,
      currentStock: 24,
      minStock: 5,
      taxStatus: TaxStatus.GRAVADO_16,
    },
    {
      sku: 'PLOM-TUB-12',
      barcode: '7591234000035',
      description: 'Tubo PVC Agua Fría 1/2" x 6m',
      categoryId: catPlumbing.id,
      unitOfMeasure: UnitOfMeasure.UNIDAD,
      unitCostUsd: 3.2,
      profitMarginPct: 35,
      priceUsd: 4.32,
      currentStock: 45,
      minStock: 10,
      taxStatus: TaxStatus.EXENTO,
    },
  ];

  for (const prod of sampleProducts) {
    const existing = await prisma.product.findUnique({ where: { sku: prod.sku } });
    if (!existing) {
      const created = await prisma.product.create({ data: prod });
      await prisma.kardexMovement.create({
        data: {
          productId: created.id,
          movementType: 'IN',
          reason: 'INITIAL_IMPORT',
          quantity: prod.currentStock,
          previousStock: 0,
          newStock: prod.currentStock,
          unitCostUsd: prod.unitCostUsd,
          notes: 'Carga inicial semilla',
          userId: admin.id,
        },
      });
    }
  }

  console.log('Seed completado para Ferreelectric El Bosque.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
