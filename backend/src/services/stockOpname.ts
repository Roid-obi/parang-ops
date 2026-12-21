import { InventoryItemType, Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
import { logActivity } from "../utils/activityLog";
import { daysBetween, jakartaDay } from "../utils/jakartaDate";
import { baseUnitsPerPurchaseUnit } from "../utils/purchaseUnit";
import { unitCostOf } from "../utils/recipeCost";
import {
  comparableLowStockThreshold,
  derivePrepStockHealth,
  deriveStockStatus,
} from "../utils/stockStatus";
import { getInventoryBreakdown } from "./inventoryValue";

type Db = Prisma.TransactionClient;

export interface CountableItem {
  itemType: InventoryItemType;
  itemId: string;
  name: string;
  category: string;
  unit: string;
  /** What the system thinks is there, in `unit`. */
  stock: number;
  /** A bigger unit people may count in, e.g. 1 galon = 19 L. */
  purchaseUnit: { name: string; size: number } | null;
}

interface PricedItem extends CountableItem {
  /** Rp the current stock adds to Nilai Persediaan. */
  value: number;
  unitCost: number;
  statusFor: (stock: number) => string | null;
}

export interface CountLine {
  itemType: InventoryItemType;
  itemId: string;
  counted: number;
  /** The system stock when it was counted. */
  expected: number;
}

/** Stock moved after it was counted, so the difference means nothing. */
export class StockChangedError extends Error {
  constructor() {
    super("Stok beberapa barang berubah sejak dihitung. Hitung ulang barang yang ditandai.");
  }
}

/* Deducting recipes leaves float noise in the database (13.934999999999999),
 * which Prisma already rounds when reading. Stock is therefore compared to
 * 6 decimals, never exactly. */
const STOCK_TOLERANCE = 1e-6;

function roundStock(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

/** Everything a full count covers. Empty packs are left out: they are
 * finished batches, not something to look for on a shelf. */
async function loadItems(db: Db): Promise<PricedItem[]> {
  const inventoryCategory = { select: { name: true } };
  const raws = await db.rawIngredient.findMany({
    include: { inventoryCategory },
    orderBy: { namaBahan: "asc" },
  });
  const lastLines = await db.purchaseItem.findMany({
    where: { quantity: { gt: 0 } },
    orderBy: [{ purchase: { purchasedAt: "desc" } }, { purchase: { createdAt: "desc" } }],
    distinct: ["rawIngredientId"],
    select: { rawIngredientId: true, quantity: true, lineTotal: true },
  });
  const packs = await db.packedStock.findMany({
    where: { stok: { gt: 0 } },
    include: { sourceIngredient: { select: { inventoryCategory } } },
    orderBy: [{ packName: "asc" }, { packedAt: "asc" }],
  });
  const prepared = await db.preparedIngredient.findMany({ orderBy: { name: "asc" } });

  const lastPrice = new Map(lastLines.map((l) => [l.rawIngredientId, l.lineTotal / l.quantity]));
  return [
    ...raws.map((raw): PricedItem => {
      const size = baseUnitsPerPurchaseUnit(raw);
      const stock = roundStock(raw.stok);
      return {
        itemType: "RAW",
        itemId: raw.id,
        name: raw.namaBahan,
        category: raw.inventoryCategory?.name ?? "Tanpa kategori",
        unit: raw.satuan,
        stock,
        purchaseUnit: raw.planningUnit && size !== 1 ? { name: raw.planningUnit, size } : null,
        value: raw.stok > 0 ? (raw.hargaBeli ?? 0) : 0,
        // Goods found where the system had none carry no cost of their
        // own: use the last price paid, else Stock List's reference price.
        unitCost: unitCostOf({ ...raw, stok: stock }) || lastPrice.get(raw.id) || (raw.pricePerUnit ?? 0) / size,
        statusFor: (stock) =>
          deriveStockStatus(
            stock,
            raw.tanggalExpired,
            comparableLowStockThreshold(raw.lowStockThreshold, raw)
          ),
      };
    }),
    ...packs.map((pack): PricedItem => {
      const unitCost = pack.costPerPack ?? 0;
      return {
        itemType: "PACKED",
        itemId: pack.id,
        name: `${pack.packName} (${pack.stockCode}, ${pack.weightPerPack} ${pack.weightUnit})`,
        category: "Repacked Stock",
        unit: "pack",
        stock: roundStock(pack.stok),
        purchaseUnit: null,
        value: Math.round(pack.stok * unitCost),
        unitCost,
        statusFor: () => null,
      };
    }),
    ...prepared.map((prep): PricedItem => ({
      itemType: "PREPARED",
      itemId: prep.id,
      name: prep.name,
      category: "Bahan olahan (prep)",
      unit: prep.satuan,
      stock: roundStock(prep.stok),
      purchaseUnit: null,
      value: prep.stok > 0 ? prep.totalCostBasis : 0,
      unitCost: roundStock(prep.stok) > 0 ? prep.totalCostBasis / prep.stok : 0,
      statusFor: (stock) =>
        derivePrepStockHealth(stock, prep.lowStockThreshold, prep.tanggalExpired),
    })),
  ];
}

export async function getCountSheet(): Promise<CountableItem[]> {
  return (await loadItems(prisma)).map(
    ({ itemType, itemId, name, category, unit, stock, purchaseUnit }) => ({
      itemType,
      itemId,
      name,
      category,
      unit,
      stock,
      purchaseUnit,
    })
  );
}

interface StockUpdate {
  item: PricedItem;
  counted: number;
  value: number;
}

/** One statement per pool: a first count can correct a hundred items.
 * Only touches rows whose stock is still what was counted against. */
async function writeStock(tx: Db, itemType: InventoryItemType, updates: StockUpdate[]) {
  if (updates.length === 0) return;
  const from = Prisma.sql`unnest(
    ${updates.map((u) => u.item.itemId)}::text[],
    ${updates.map((u) => u.item.stock)}::float8[],
    ${updates.map((u) => u.counted)}::float8[],
    ${updates.map((u) => u.value)}::int[],
    ${updates.map((u) => u.item.statusFor(u.counted) ?? "")}::text[]
  ) AS v(id, expected, counted, value, status) 
    WHERE t.id = v.id AND abs(t.stok - v.expected) < ${STOCK_TOLERANCE}::float8`;
  const updatedAt = Prisma.sql`updated_at = now() AT TIME ZONE 'utc'`;

  const written =
    itemType === "RAW"
      ? await tx.$executeRaw`UPDATE raw_ingredients t SET stok = v.counted, harga_beli = v.value,
          status = v.status::"StockStatus", ${updatedAt} FROM ${from}`
      : itemType === "PREPARED"
        ? await tx.$executeRaw`UPDATE prepared_ingredients t SET stok = v.counted,
            total_cost_basis = v.value, status = v.status::"PrepStockHealth", ${updatedAt} FROM ${from}`
        : await tx.$executeRaw`UPDATE packed_stocks t SET stok = v.counted, ${updatedAt} FROM ${from}`;
  if (written !== updates.length) throw new StockChangedError();
}

/** Saves a count: system stock becomes the counted stock, and every
 * difference is kept with its value. */
export async function createStockOpname(params: {
  lines: CountLine[];
  note: string | null;
  countedBy: string;
}) {
  const { lines, note, countedBy } = params;
  return stockTransaction(
    async (tx) => {
      const items = await loadItems(tx);
      const keyOf = (i: { itemType: string; itemId: string }) => `${i.itemType}:${i.itemId}`;
      const itemOf = new Map(items.map((item) => [keyOf(item), item]));

      const updates = lines.map((line): StockUpdate => {
        const item = itemOf.get(keyOf(line));
        if (!item || item.stock !== line.expected) throw new StockChangedError();
        const counted = roundStock(line.counted);
        const value = counted === item.stock ? item.value : Math.round(counted * item.unitCost);
        return { item, counted, value };
      });
      const changed = updates.filter((u) => u.counted !== u.item.stock);
      const changedRaw = changed.filter((u) => u.item.itemType === "RAW");

      const valueBefore = (await getInventoryBreakdown(tx)).value.total;
      for (const type of Object.values(InventoryItemType)) {
        await writeStock(tx, type, changed.filter((u) => u.item.itemType === type));
      }
      await tx.rawIngredientStockEvent.createMany({
        data: changedRaw.map(({ item, counted, value }) => ({
          rawIngredientId: item.itemId,
          type: "ADJUSTMENT" as const,
          quantityDelta: counted - item.stock,
          costDelta: value - item.value,
          note: "Stok opname",
          recordedBy: countedBy,
        })),
      });

      const opname = await tx.stockOpname.create({
        data: {
          countedBy,
          note,
          isComplete: lines.length === items.length,
          itemCount: lines.length,
          valueBefore,
          valueAfter: updates.reduce((sum, u) => sum + u.value - u.item.value, valueBefore),
          items: {
            createMany: {
              data: updates.map(({ item, counted, value }) => ({
                itemType: item.itemType,
                itemId: item.itemId,
                name: item.name,
                unit: item.unit,
                systemQty: item.stock,
                countedQty: counted,
                valueDelta: value - item.value,
                hasPrice: counted === 0 || value > 0,
              })),
            },
          },
        },
      });
      await logActivity(tx, {
        entityType: "StockOpname",
        entityId: opname.id,
        entityName: `${opname.itemCount} barang`,
        action: "CREATE",
        changes: [
          { field: "selisih", from: null, to: changed.length },
          { field: "nilaiPersediaan", from: valueBefore, to: opname.valueAfter },
        ],
        actorName: countedBy,
      });
      return opname;
    },
    { timeout: 60_000 }
  );
}

export interface LastOpname {
  countedAt: Date;
  daysAgo: number;
}

/** A partial count says nothing about the items it skipped, so only a
 * complete one resets the clock. */
export async function getLastCompleteOpname(): Promise<LastOpname | null> {
  const last = await prisma.stockOpname.findFirst({
    where: { isComplete: true },
    orderBy: { countedAt: "desc" },
    select: { countedAt: true },
  });
  if (!last) return null;
  const daysAgo = daysBetween(jakartaDay(last.countedAt), jakartaDay(new Date()));
  return { countedAt: last.countedAt, daysAgo };
}
