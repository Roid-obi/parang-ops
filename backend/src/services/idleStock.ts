import { InventoryItemType } from "@prisma/client";
import prisma from "../prismaClient";
import { daysBetween, jakartaDay } from "../utils/jakartaDate";

const IDLE_DAYS = 30;
/** Below this, what is left is float noise rather than goods. */
const MIN_STOCK = 1e-6;

export interface IdleStock {
  /** Rp at purchase cost. */
  total: number;
  /** Most valuable first. */
  items: {
    itemType: InventoryItemType;
    id: string;
    name: string;
    stock: number;
    unit: string;
    value: number;
    /** When it last moved, and what that was: used, bought or made, or
     * (when neither is known) first found by a stock correction. */
    since: Date;
    sinceEvent: "USED" | "RECEIVED" | "RECORDED";
    idleDays: number;
  }[];
}

/**
 * The last time each item was used: sold, prepped, repacked, or taken out
 * through Usage or Waste Log. A repacked item in a recipe is taken from
 * its sources, so it counts as use of those. Stock opname corrections are
 * not use.
 */
async function getLastUsed(): Promise<Map<string, Date>> {
  const rows = await prisma.$queryRaw<{ pool: InventoryItemType; id: string; at: Date }[]>`
    WITH repack_sources AS (
      SELECT id AS repacked_item_id, source_ingredient_id AS raw_id FROM repacked_items
      UNION
      SELECT repacked_item_id, raw_ingredient_id FROM repacked_item_ingredients
    ), used AS (
      SELECT i.raw_ingredient_id, i.packed_stock_id, i.prepared_ingredient_id, t.created_at AS at
        FROM transaction_ingredients i JOIN transactions t ON t.id = i.transaction_id
      UNION ALL
      SELECT s.raw_id, NULL, NULL, t.created_at
        FROM transaction_ingredients i
        JOIN transactions t ON t.id = i.transaction_id
        JOIN repack_sources s ON s.repacked_item_id = i.repacked_item_id
      UNION ALL
      SELECT i.raw_ingredient_id, i.packed_stock_id, i.prepared_ingredient_id, l.created_at
        FROM preparation_log_ingredients i JOIN preparation_logs l ON l.id = i.log_id
      UNION ALL
      SELECT source_ingredient_id, NULL, NULL, packed_at FROM packed_stocks
      UNION ALL
      SELECT i.raw_ingredient_id, NULL, NULL, p.packed_at
        FROM packed_stock_ingredients i JOIN packed_stocks p ON p.id = i.packed_stock_id
      UNION ALL
      SELECT raw_ingredient_id, packed_stock_id, prepared_ingredient_id, created_at
        FROM inventory_adjustments
    )
    SELECT 'RAW' AS pool, raw_ingredient_id AS id, max(at) AS at
      FROM used WHERE raw_ingredient_id IS NOT NULL GROUP BY 2
    UNION ALL
    SELECT 'PACKED', packed_stock_id, max(at)
      FROM used WHERE packed_stock_id IS NOT NULL GROUP BY 2
    UNION ALL
    SELECT 'PREPARED', prepared_ingredient_id, max(at)
      FROM used WHERE prepared_ingredient_id IS NOT NULL GROUP BY 2`;
  return new Map(rows.map((row) => [`${row.pool}:${row.id}`, row.at]));
}

/**
 * Persediaan Tidak Bergerak, right now: goods on hand that nobody has
 * used for 30 days or more. Goods that came in more recently than that
 * have not had 30 days to be used, so they don't count yet.
 */
export async function getIdleStock(): Promise<IdleStock> {
  const onHand = { stok: { gt: MIN_STOCK } };
  const [lastUsed, raws, packs, prepared] = await Promise.all([
    getLastUsed(),
    prisma.rawIngredient.findMany({
      where: onHand,
      select: {
        id: true,
        namaBahan: true,
        satuan: true,
        stok: true,
        hargaBeli: true,
        createdAt: true,
        purchaseItems: {
          orderBy: { purchase: { purchasedAt: "desc" } },
          take: 1,
          select: { purchase: { select: { purchasedAt: true } } },
        },
        stockEvents: {
          where: { quantityDelta: { gt: 0 } },
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    }),
    prisma.packedStock.findMany({
      where: onHand,
      select: { id: true, packName: true, stockCode: true, stok: true, costPerPack: true, packedAt: true },
    }),
    prisma.preparedIngredient.findMany({
      where: onHand,
      select: {
        id: true,
        name: true,
        satuan: true,
        stok: true,
        totalCostBasis: true,
        lastLoggedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const stock = [
    ...raws.map((raw) => ({
      itemType: "RAW" as const,
      id: raw.id,
      name: raw.namaBahan,
      stock: raw.stok,
      unit: raw.satuan,
      value: raw.hargaBeli ?? 0,
      receivedAt: raw.purchaseItems[0]?.purchase.purchasedAt ?? null,
      // Not when the item was added to Stock List: that says nothing
      // about when there was any of it.
      recordedAt: raw.stockEvents[0]?.createdAt ?? raw.createdAt,
    })),
    ...packs.map((pack) => ({
      itemType: "PACKED" as const,
      id: pack.id,
      name: `${pack.packName} (${pack.stockCode})`,
      stock: pack.stok,
      unit: "pack",
      value: Math.round(pack.stok * (pack.costPerPack ?? 0)),
      receivedAt: pack.packedAt,
      recordedAt: pack.packedAt,
    })),
    ...prepared.map((prep) => ({
      itemType: "PREPARED" as const,
      id: prep.id,
      name: prep.name,
      stock: prep.stok,
      unit: prep.satuan,
      value: prep.totalCostBasis,
      receivedAt: prep.lastLoggedAt,
      recordedAt: prep.createdAt,
    })),
  ];

  const today = jakartaDay(new Date());
  const items = stock
    .map(({ receivedAt, recordedAt, ...item }) => {
      const usedAt = lastUsed.get(`${item.itemType}:${item.id}`);
      let since = recordedAt;
      let sinceEvent: IdleStock["items"][number]["sinceEvent"] = "RECORDED";
      if (usedAt && (!receivedAt || usedAt >= receivedAt)) {
        since = usedAt;
        sinceEvent = "USED";
      } else if (receivedAt) {
        since = receivedAt;
        sinceEvent = "RECEIVED";
      }
      return { ...item, since, sinceEvent, idleDays: daysBetween(jakartaDay(since), today) };
    })
    .filter((item) => item.idleDays >= IDLE_DAYS)
    .sort((a, b) => b.value - a.value);

  return { total: items.reduce((sum, item) => sum + item.value, 0), items };
}
