import prisma from "../prismaClient";

export interface PurchaseTotals {
  total: number;
  transactionCount: number;
  /** Largest first; always adds up to `total`. */
  bySupplier: { supplier: string; total: number }[];
}

/**
 * Total Pembelian: the ONE source for what was spent on stock between
 * two moments (inclusive), by purchase date. Every page that shows a
 * purchase total must call this.
 *
 * Uses the purchase header's totalPrice, the amount actually paid. Do
 * not re-derive it from the lines: PurchaseItem.pricePerUnit is stored
 * in whole Rp, so quantity × price drifts from the real total.
 */
export async function getPurchaseTotals(from: Date, to: Date): Promise<PurchaseTotals> {
  const purchases = await prisma.purchase.findMany({
    where: { purchasedAt: { gte: from, lte: to } },
    select: { supplier: true, totalPrice: true },
  });

  const spend = new Map<string, number>();
  for (const { supplier, totalPrice } of purchases) {
    spend.set(supplier, (spend.get(supplier) ?? 0) + totalPrice);
  }
  const bySupplier = [...spend]
    .map(([supplier, total]) => ({ supplier, total }))
    .sort((a, b) => b.total - a.total);

  return {
    total: bySupplier.reduce((sum, s) => sum + s.total, 0),
    transactionCount: purchases.length,
    bySupplier,
  };
}
