import prisma from "../prismaClient";

export interface InventoryValue {
  /** Stock List items, at purchase cost. */
  raw: number;
  /** Repacked Stock on hand. */
  repacked: number;
  /** Prep stock on hand. */
  prepared: number;
  total: number;
}

/**
 * Nilai Persediaan: the ONE definition of what the goods on hand are
 * worth right now, in Rp at actual purchase cost. Every page that shows
 * an inventory value must call this.
 *
 * All three pools count. Repacking and prepping MOVE cost out of the
 * source item (its hargaBeli goes down by what the pack or batch takes),
 * so summing the pools never counts anything twice, while leaving one
 * out makes goods that are still in the store disappear from the value.
 *
 * Current state only: there is no history to answer "as of last month"
 * until stock snapshots exist.
 */
export async function getInventoryValue(): Promise<InventoryValue> {
  const [rawAgg, preparedAgg, packs] = await Promise.all([
    // hargaBeli is the cost basis of the whole current stock, not a unit
    // price. An item with nothing on hand is worth nothing, even if
    // rounding left a few Rp behind.
    prisma.rawIngredient.aggregate({ where: { stok: { gt: 0 } }, _sum: { hargaBeli: true } }),
    prisma.preparedIngredient.aggregate({
      where: { stok: { gt: 0 } },
      _sum: { totalCostBasis: true },
    }),
    prisma.packedStock.findMany({
      where: { stok: { gt: 0 } },
      select: { stok: true, costPerPack: true },
    }),
  ]);

  // Rounded per pool, so the parts always add up to the total on screen.
  const raw = Math.round(rawAgg._sum.hargaBeli ?? 0);
  const repacked = Math.round(packs.reduce((sum, p) => sum + p.stok * (p.costPerPack ?? 0), 0));
  const prepared = Math.round(preparedAgg._sum.totalCostBasis ?? 0);
  return { raw, repacked, prepared, total: raw + repacked + prepared };
}
