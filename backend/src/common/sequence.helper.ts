import { Prisma } from '@prisma/client';

export async function nextSequenceNumber(
  tx: Prisma.TransactionClient,
  key: string,
  defaultPrefix = '',
  defaultPadding = 6,
): Promise<string> {
  const existing = await tx.sequenceCounter.findUnique({ where: { key } });
  if (!existing) {
    const created = await tx.sequenceCounter.create({
      data: {
        key,
        prefix: defaultPrefix,
        currentVal: 1,
        padding: defaultPadding,
      },
    });
    return `${created.prefix}${String(created.currentVal).padStart(created.padding, '0')}`;
  }

  const updated = await tx.sequenceCounter.update({
    where: { key },
    data: { currentVal: { increment: 1 } },
  });

  return `${updated.prefix}${String(updated.currentVal).padStart(updated.padding, '0')}`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
