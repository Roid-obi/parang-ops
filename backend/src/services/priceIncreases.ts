import prisma from "../prismaClient";
import { baseUnitsPerPurchaseUnit } from "../utils/purchaseUnit";
import { getMenusByIngredient } from "./recipeUsage";

/** Smaller rises are not worth the owner's attention. */
const MIN_INCREASE = 0.05;

export interface PriceIncreases {
  /** Items bought in the period that also have an earlier purchase. */
  comparedCount: number;
  /** Steepest first. */
  items: {
    id: string;
    name: string;
    /** Prices are Rp per `priceUnit`, as actually paid. */
    previousPrice: number;
    latestPrice: number;
    priceUnit: string;
    previousAt: Date;
    latestAt: Date;
    /** 0.06 = 6% more expensive. */
    increase: number;
    /** Products whose recipe uses the item. */
    menus: string[];
  }[];
}

/** Items whose latest purchase between two moments (inclusive) cost over
 * 5% more per base unit than the purchase before it. */
export async function getPriceIncreases(from: Date, to: Date): Promise<PriceIncreases> {
  const ingredients = await prisma.rawIngredient.findMany({
    where: { purchaseItems: { some: { purchase: { purchasedAt: { gte: from, lte: to } } } } },
    select: {
      id: true,
      namaBahan: true,
      satuan: true,
      planningUnit: true,
      weightPerPack: true,
      purchaseItems: {
        where: { quantity: { gt: 0 }, purchase: { purchasedAt: { lte: to } } },
        orderBy: [{ purchase: { purchasedAt: "desc" } }, { purchase: { createdAt: "desc" } }],
        select: {
          purchaseId: true,
          quantity: true,
          lineTotal: true,
          purchase: { select: { purchasedAt: true } },
        },
      },
    },
  });

  let comparedCount = 0;
  const items: PriceIncreases["items"] = [];
  for (const item of ingredients) {
    // One price per purchase, even if it lists the item twice.
    const purchases = new Map<string, { quantity: number; total: number; at: Date }>();
    for (const line of item.purchaseItems) {
      const sum = purchases.get(line.purchaseId) ?? {
        quantity: 0,
        total: 0,
        at: line.purchase.purchasedAt,
      };
      sum.quantity += line.quantity;
      sum.total += line.lineTotal;
      purchases.set(line.purchaseId, sum);
    }

    const [latest, previous] = purchases.values();
    // Goods received for free say nothing about the price.
    if (!latest || !previous || latest.total <= 0 || previous.total <= 0) continue;
    comparedCount++;

    const latestPrice = latest.total / latest.quantity;
    const previousPrice = previous.total / previous.quantity;
    const increase = latestPrice / previousPrice - 1;
    // The margin keeps float noise from letting an exact 5% through.
    if (increase <= MIN_INCREASE + 1e-9) continue;

    const baseUnits = baseUnitsPerPurchaseUnit(item);
    items.push({
      id: item.id,
      name: item.namaBahan,
      previousPrice: Math.round(previousPrice * baseUnits),
      latestPrice: Math.round(latestPrice * baseUnits),
      priceUnit: item.planningUnit || item.satuan,
      previousAt: previous.at,
      latestAt: latest.at,
      increase,
      menus: [],
    });
  }

  if (items.length > 0) {
    const menusByIngredient = await getMenusByIngredient();
    for (const item of items) item.menus = menusByIngredient.get(item.id) ?? [];
  }
  return { comparedCount, items: items.sort((a, b) => b.increase - a.increase) };
}
