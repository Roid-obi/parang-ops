import { Prisma } from "@prisma/client";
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

export interface InventoryCategoryValue {
  name: string;
  /** "Bahan Baku", "Non Baku", … as set on Category List. */
  inventoryType: string;
  total: number;
}

export interface InventoryBreakdown {
  value: InventoryValue;
  /** Largest first; always adds up to `value.total`. */
  byCategory: InventoryCategoryValue[];
}

/** Prep stock has no inventory category of its own, and is made from raw
 * materials. */
const PREP_CATEGORY = { name: "Bahan olahan (prep)", inventoryType: "Bahan Baku" };
const NO_CATEGORY = { name: "Tanpa kategori", inventoryType: "Tanpa kategori" };

/**
 * Nilai Persediaan: the ONE definition of what the goods on hand are
 * worth right now, in Rp at actual purchase cost. Every page that shows
 * an inventory value must use this (or getInventoryValue below).
 *
 * All three pools count. Repacking and prepping MOVE cost out of the
 * source item (its hargaBeli goes down by what the pack or batch takes),
 * so summing the pools never counts anything twice, while leaving one
 * out makes goods that are still in the store disappear from the value.
 *
 * Current state only; for the end of a past month see inventoryHistory.ts.
 */
export async function getInventoryBreakdown(
  db: Prisma.TransactionClient = prisma
): Promise<InventoryBreakdown> {
  const inventoryCategory = { select: { name: true, inventoryType: true } };
  const [items, packs, preparedAgg] = await Promise.all([
    // hargaBeli is the cost basis of the whole current stock, not a unit
    // price. An item with nothing on hand is worth nothing, even if
    // rounding left a few Rp behind.
    db.rawIngredient.findMany({
      where: { stok: { gt: 0 } },
      select: { hargaBeli: true, inventoryCategory },
    }),
    db.packedStock.findMany({
      where: { stok: { gt: 0 } },
      select: {
        stok: true,
        costPerPack: true,
        sourceIngredient: { select: { inventoryCategory } },
      },
    }),
    db.preparedIngredient.aggregate({
      where: { stok: { gt: 0 } },
      _sum: { totalCostBasis: true },
    }),
  ]);

  const value: InventoryValue = { raw: 0, repacked: 0, prepared: 0, total: 0 };
  const categories = new Map<string, InventoryCategoryValue>();
  const add = (
    pool: "raw" | "repacked" | "prepared",
    category: { name: string; inventoryType: string } | null,
    amount: number
  ) => {
    if (amount === 0) return;
    value[pool] += amount;
    value.total += amount;
    const { name, inventoryType } = category ?? NO_CATEGORY;
    // The same name can exist under two inventory types.
    const key = `${inventoryType}|${name}`;
    const entry = categories.get(key) ?? { name, inventoryType, total: 0 };
    entry.total += amount;
    categories.set(key, entry);
  };

  for (const item of items) add("raw", item.inventoryCategory, item.hargaBeli ?? 0);
  // Rounded per pack, so every grouping adds up to the same total.
  for (const pack of packs) {
    add(
      "repacked",
      pack.sourceIngredient.inventoryCategory,
      Math.round(pack.stok * (pack.costPerPack ?? 0))
    );
  }
  add("prepared", PREP_CATEGORY, preparedAgg._sum.totalCostBasis ?? 0);

  return { value, byCategory: [...categories.values()].sort((a, b) => b.total - a.total) };
}

export async function getInventoryValue(): Promise<InventoryValue> {
  return (await getInventoryBreakdown()).value;
}
