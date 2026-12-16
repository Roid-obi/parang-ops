import { WasteReason } from "@prisma/client";
import prisma from "../prismaClient";

const TOP_ITEM_COUNT = 5;

export interface WasteTotals {
  total: number;
  /** Waste records in the period. */
  count: number;
  /** Largest first. Null = recorded before a reason was required. */
  byReason: { reason: WasteReason | null; total: number }[];
  /** The most expensive items, largest first. */
  topItems: {
    name: string;
    quantity: number;
    unit: string;
    total: number;
    reasons: (WasteReason | null)[];
  }[];
}

/**
 * Waste between two moments (inclusive). It is recorded in two places:
 * Waste Log for stock items, and Sales Log for finished products, whose
 * value is the cost of their ingredients.
 */
export async function getWasteTotals(from: Date, to: Date): Promise<WasteTotals> {
  const where = { category: "WASTE" as const, createdAt: { gte: from, lte: to } };
  const [adjustments, products] = await Promise.all([
    prisma.inventoryAdjustment.findMany({
      where,
      select: {
        quantity: true,
        cost: true,
        wasteReason: true,
        rawIngredient: { select: { namaBahan: true, satuan: true } },
        packedStock: { select: { packName: true, weightUnit: true } },
        preparedIngredient: { select: { name: true, satuan: true } },
      },
    }),
    prisma.transaction.findMany({
      where,
      select: { menuName: true, quantity: true, cogsAmount: true, wasteReason: true },
    }),
  ]);

  const records = [
    ...adjustments.map((a) => ({
      name:
        a.rawIngredient?.namaBahan ??
        a.packedStock?.packName ??
        a.preparedIngredient?.name ??
        "Barang yang sudah dihapus",
      unit: a.rawIngredient?.satuan ?? a.packedStock?.weightUnit ?? a.preparedIngredient?.satuan ?? "",
      quantity: a.quantity,
      total: a.cost,
      reason: a.wasteReason,
    })),
    ...products.map((p) => ({
      name: p.menuName,
      unit: "porsi",
      quantity: p.quantity,
      total: p.cogsAmount,
      reason: p.wasteReason,
    })),
  ];

  const reasons = new Map<WasteReason | null, number>();
  const items = new Map<string, WasteTotals["topItems"][number]>();
  for (const { name, unit, quantity, total, reason } of records) {
    reasons.set(reason, (reasons.get(reason) ?? 0) + total);

    const key = `${name}|${unit}`;
    const item = items.get(key) ?? { name, unit, quantity: 0, total: 0, reasons: [] };
    item.quantity += quantity;
    item.total += total;
    if (!item.reasons.includes(reason)) item.reasons.push(reason);
    items.set(key, item);
  }

  return {
    total: records.reduce((sum, r) => sum + r.total, 0),
    count: records.length,
    byReason: [...reasons]
      .map(([reason, total]) => ({ reason, total }))
      .sort((a, b) => b.total - a.total),
    topItems: [...items.values()].sort((a, b) => b.total - a.total).slice(0, TOP_ITEM_COUNT),
  };
}
