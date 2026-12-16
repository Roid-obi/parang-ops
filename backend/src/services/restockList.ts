import prisma from "../prismaClient";
import { baseUnitsPerPurchaseUnit } from "../utils/purchaseUnit";
import { comparableLowStockThreshold, deriveStockTier } from "../utils/stockStatus";

export interface RestockItem {
  id: string;
  name: string;
  category: string | null;
  stock: number;
  minimum: number;
  unit: string;
  tier: "LOW_STOCK" | "OUT_OF_STOCK";
  /** Who to buy from: the last supplier if it still supplies the item,
   * else the first one linked to it. Null = no linked supplier, so the
   * purchase form can't offer the item yet. */
  supplier: { id: string; name: string } | null;
  /** Null = never bought through a purchase. */
  lastPurchase: {
    supplier: string;
    purchasedAt: Date;
    /** Rp per `priceUnit`, as actually paid. */
    price: number;
    priceUnit: string;
  } | null;
}

/** Stock List items that are out of stock or at their minimum, right now.
 * Same rule as the Dashboard's Stock Alerts. */
export async function getRestockList(): Promise<RestockItem[]> {
  const ingredients = await prisma.rawIngredient.findMany({
    select: {
      id: true,
      namaBahan: true,
      stok: true,
      satuan: true,
      lowStockThreshold: true,
      lowStockThresholdUnit: true,
      planningUnit: true,
      weightPerPack: true,
      weightPerPackUnit: true,
      inventoryCategory: { select: { name: true } },
      supplierLinks: { select: { supplier: { select: { id: true, supplierName: true } } } },
    },
    orderBy: { namaBahan: "asc" },
  });

  const alerting = ingredients.flatMap((item) => {
    const minimum =
      comparableLowStockThreshold(item.lowStockThreshold, item) ?? item.lowStockThreshold;
    const tier = deriveStockTier(item.stok, minimum);
    return tier === "IN_STOCK" ? [] : [{ item, minimum, tier }];
  });

  const lastLines = await prisma.purchaseItem.findMany({
    where: { rawIngredientId: { in: alerting.map((a) => a.item.id) }, quantity: { gt: 0 } },
    orderBy: [{ purchase: { purchasedAt: "desc" } }, { purchase: { createdAt: "desc" } }],
    distinct: ["rawIngredientId"],
    select: {
      rawIngredientId: true,
      quantity: true,
      lineTotal: true,
      purchase: {
        select: {
          supplierId: true,
          supplier: true,
          purchasedAt: true,
          supplierRef: { select: { supplierName: true } },
        },
      },
    },
  });
  const lastLineOf = new Map(lastLines.map((line) => [line.rawIngredientId, line]));

  return alerting.map(({ item, minimum, tier }) => {
    const last = lastLineOf.get(item.id);
    const links = item.supplierLinks.map((link) => link.supplier);
    const supplier = links.find((s) => s.id === last?.purchase.supplierId) ?? links[0];
    // Quantities are stored in base units; people know the price per
    // purchase unit, which is also what the purchase form asks for.
    const baseUnits = baseUnitsPerPurchaseUnit(item);

    return {
      id: item.id,
      name: item.namaBahan,
      category: item.inventoryCategory?.name ?? null,
      stock: item.stok,
      minimum,
      unit: item.satuan,
      tier,
      supplier: supplier ? { id: supplier.id, name: supplier.supplierName } : null,
      lastPurchase: last
        ? {
            supplier: last.purchase.supplierRef?.supplierName ?? last.purchase.supplier,
            purchasedAt: last.purchase.purchasedAt,
            price: Math.round((last.lineTotal / last.quantity) * baseUnits),
            priceUnit: item.planningUnit || item.satuan,
          }
        : null,
    };
  });
}
