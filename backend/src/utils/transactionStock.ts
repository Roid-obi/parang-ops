import {
  Prisma,
  PreparedIngredient,
  RawIngredient,
  RawIngredientCostGroup,
  IngredientSourceType,
} from "@prisma/client";
import { comparableLowStockThreshold, derivePrepStockHealth, deriveStockStatus } from "./stockStatus";
import { unitCostOf, preparedUnitCostOf } from "./recipeCost";
import { packedStockCosts, repackComposition } from "./costing";
import { plannedPrepUnitCost } from "./nestedPrepCosts";
import { baseUnitsPerPurchaseUnit } from "./purchaseUnit";
import type { IsCounted } from "./countedStock";

type TxClient = Prisma.TransactionClient;

/**
 * Moves a raw ingredient's stock AND its stock value together, the same
 * way Prep Log and stock adjustments do. `unitCostOf` is
 * hargaBeli / stok, so shrinking `stok` without shrinking `hargaBeli`
 * would quietly inflate the unit cost of everything left on the shelf.
 * Negative deltas consume, positive deltas give back (a reversal).
 */
async function moveRawStock(
  tx: TxClient,
  raw: RawIngredient,
  quantityDelta: number,
  costDelta: number
): Promise<number> {
  const newStok = Math.max(0, raw.stok + quantityDelta);
  const newHargaBeli = Math.max(0, (raw.hargaBeli ?? 0) + costDelta);
  const newStatus = deriveStockStatus(
    newStok,
    raw.tanggalExpired,
    comparableLowStockThreshold(raw.lowStockThreshold, raw)
  );
  await tx.rawIngredient.update({
    where: { id: raw.id },
    data: { stok: newStok, hargaBeli: newHargaBeli, status: newStatus },
  });
  return newStok;
}

/** The nested `ingredients.create` payload for a Transaction — every
 * pool's id included, so usage history can trace RAW and REPACKED rows
 * too (and so a reversal knows what to give back). */
export function transactionIngredientRows(breakdown: IngredientCostBreakdownRow[]) {
  return breakdown.map((row) => ({
    sourceType: row.sourceType,
    packedStockId: row.packedStockId,
    preparedIngredientId: row.preparedIngredientId,
    rawIngredientId: row.rawIngredientId ?? null,
    repackedItemId: row.repackedItemId ?? null,
    costGroup: row.costGroup,
    quantity: row.quantity,
    costAtUse: row.costAtUse,
    stockTaken: row.stockTaken,
    costTaken: row.costTaken,
  }));
}

export interface IngredientCostBreakdownRow {
  sourceType: IngredientSourceType;
  packedStockId: string | null;
  preparedIngredientId: string | null;
  repackedItemId?: string | null;
  rawIngredientId?: string | null;
  costGroup: RawIngredientCostGroup;
  /** What the recipe asked for. */
  quantity: number;
  /** Cost of the whole `quantity`, also when stock fell short. */
  costAtUse: number;
  /** What really left the stock record, in the same unit as `quantity`:
   * less when stock ran out, 0 when a later count already covers it. A
   * reversal gives back exactly this. */
  stockTaken: number;
  costTaken: number;
}

/** Sold according to the recipe, but not on record as stock. */
export interface StockShortage {
  name: string;
  unit: string;
  missing: number;
}

export interface TransactionEffectResult {
  /** True if any consumed ingredient's resulting status is LOW_STOCK
   * or EXPIRED — surfaces a "LOW INGREDIENT" warning on the row. */
  stockLowFlag: boolean;
  /** Sum of costAtUse across all consumed ingredients — this is the
   * transaction's real cogsAmount, computed from *current* ingredient
   * prices rather than the menu's possibly-stale totalCogs snapshot. */
  totalCogs: number;
  /** Per-ingredient cost snapshot, persisted as TransactionIngredient
   * rows so the COGS Ratio breakdown can be computed later without
   * re-deriving from the menu (which may have changed since). */
  breakdown: IngredientCostBreakdownRow[];
  shortages: StockShortage[];
}

/** Below this, a difference is float noise rather than goods. */
const STOCK_TOLERANCE = 1e-6;

function takeFrom(stock: number, wanted: number, counted: boolean) {
  const taken = counted ? 0 : Math.min(Math.max(0, stock), wanted);
  const missing = counted ? 0 : wanted - taken;
  return { taken, missing: missing > STOCK_TOLERANCE ? missing : 0 };
}

const PACK_FOR_SALE = {
  sourceIngredient: true,
  ingredients: { include: { rawIngredient: true } },
} satisfies Prisma.PackedStockInclude;
type PackForSale = Prisma.PackedStockGetPayload<{ include: typeof PACK_FOR_SALE }>;

/** What the latest batch cost per unit, for prep stock that ran out. */
async function lastPrepUnitCost(tx: TxClient, preparedIngredientId: string): Promise<number> {
  const log = await tx.preparationLog.findFirst({
    where: { preparedIngredientId, totalOutputQuantity: { gt: 0 } },
    orderBy: { createdAt: "desc" },
    select: { totalOutputQuantity: true, ingredients: { select: { costAtUse: true } } },
  });
  if (!log) return 0;
  return log.ingredients.reduce((sum, i) => sum + i.costAtUse, 0) / log.totalOutputQuantity;
}

/** Rp per base unit. An item that ran out has no cost basis left, so the
 * last purchase price stands in (then the planned price): goods that were
 * sold never cost Rp 0. */
async function rawUnitCost(tx: TxClient, raw: RawIngredient): Promise<number> {
  const current = unitCostOf(raw);
  if (current > 0) return current;
  const last = await tx.purchaseItem.findFirst({
    where: { rawIngredientId: raw.id, quantity: { gt: 0 } },
    orderBy: [{ purchase: { purchasedAt: "desc" } }, { purchase: { createdAt: "desc" } }],
    select: { quantity: true, lineTotal: true },
  });
  if (last && last.lineTotal > 0) return last.lineTotal / last.quantity;
  return (raw.pricePerUnit ?? 0) / baseUnitsPerPurchaseUnit(raw);
}

/** Rp per unit of prep stock. Stock without a value (made from goods that
 * had none, or used up) is costed like its latest batch, then like its
 * recipe at purchase prices. Only the sale's cost uses the stand-in: the
 * stock value itself never gains Rupiah that were not on record. */
async function prepUnitCost(tx: TxClient, prepared: PreparedIngredient): Promise<number> {
  return (
    preparedUnitCostOf(prepared) ||
    (await lastPrepUnitCost(tx, prepared.id)) ||
    (prepared.prepItemId ? await plannedPrepUnitCost(tx, prepared.prepItemId) : 0)
  );
}

/** Rp per weight unit of a repacking run, with the same stand-in. */
function packUnitCost(pack: PackForSale): number {
  if (pack.costPerPack) return pack.costPerPack / pack.weightPerPack;
  const { current, reference } = packedStockCosts(pack);
  return current || reference;
}

/**
 * Applies a transaction's ingredient consumption by walking the
 * menu's recipe (MenuIngredient) and, per the dual-source framework,
 * decrementing the correct pool for each row:
 *  - PACKED: the menu quantity is in the pack's own weightUnit (e.g.
 *    "30 mL of Milk"), converted here to a fractional-pack amount
 *    (quantity / weightPerPack) to decrement PackedStock.stok. Cost
 *    comes from the pack's source RawIngredient(s)' current unit cost
 *    (packedStockCosts — a blend weighs each source by its share) —
 *    a repack doesn't re-price anything, so this is the same cost a
 *    Menu ingredient row shows in the modal's live preview.
 *  - REPACKED: the quantity is in packs, drawn from that item's runs
 *    oldest first. Repacking already took the raw ingredients, so a sale
 *    must not take them again. Only packs that were never recorded (none
 *    left on hand) fall back to the raw sources.
 *  - PREPARED: unchanged — decrements the PreparedIngredient's own
 *    stock and weighted-average cost basis.
 * This is what makes "a sale reaches through a packed or prepared
 * ingredient down to decrement its stock" real.
 *
 * Every transaction category (SALE, CALIBRATION, INTERNAL, WASTE)
 * consumes ingredients the same way; only the revenue side differs,
 * which the caller handles.
 *
 * Stock never goes below 0. What was missing is returned in `shortages`,
 * and each row keeps what was really taken, so a reversal can't create
 * stock. `isCounted` marks items whose stock was counted after these
 * sales: they get a cost, but no movement.
 *
 * Call it inside a stockTransaction.
 */
export async function applyTransactionEffect(
  tx: TxClient,
  menuId: string,
  transactionQuantity: number,
  isCounted: IsCounted = () => false
): Promise<TransactionEffectResult> {
  const breakdown: IngredientCostBreakdownRow[] = [];
  const shortages: StockShortage[] = [];
  let anyLow = false;

  const menu = await tx.menu.findUnique({
    where: { id: menuId },
    include: { ingredients: true },
  });
  if (!menu) return { stockLowFlag: false, totalCogs: 0, breakdown, shortages };

  const consumeRaw = async (rawIngredientId: string, quantity: number, counted: boolean) => {
    const raw = await tx.rawIngredient.findUnique({ where: { id: rawIngredientId } });
    if (!raw) return;
    const unitCost = await rawUnitCost(tx, raw);
    const { taken, missing } = takeFrom(raw.stok, quantity, counted);
    // Emptying the shelf takes its whole value along.
    const costTaken =
      taken >= raw.stok && taken > 0 ? (raw.hargaBeli ?? 0) : Math.round(unitCostOf(raw) * taken);
    if (taken > 0) {
      const left = await moveRawStock(tx, raw, -taken, -costTaken);
      if (left <= raw.lowStockThreshold) anyLow = true;
    }
    if (missing > 0) {
      anyLow = true;
      shortages.push({ name: raw.namaBahan, unit: raw.satuan, missing });
    }
    breakdown.push({
      sourceType: "RAW",
      packedStockId: null,
      preparedIngredientId: null,
      rawIngredientId: raw.id,
      repackedItemId: null,
      costGroup: raw.costGroup,
      quantity,
      costAtUse: Math.round(unitCost * quantity),
      stockTaken: taken,
      costTaken,
    });
  };

  /** `quantity` is in the pack's own weight unit, like a PACKED row. */
  const consumePack = async (
    pack: PackForSale,
    quantity: number,
    counted: boolean
  ) => {
    const { taken, missing } = takeFrom(pack.stok * pack.weightPerPack, quantity, counted);
    const unitCost = packUnitCost(pack);
    if (taken > 0) {
      const left = pack.stok - taken / pack.weightPerPack;
      await tx.packedStock.update({
        where: { id: pack.id },
        data: { stok: left > STOCK_TOLERANCE ? left : 0 },
      });
      // Packs have no trigger level: "low" means this run is used up.
      if (left <= STOCK_TOLERANCE) anyLow = true;
    }
    if (missing > 0) {
      anyLow = true;
      shortages.push({ name: pack.packName, unit: pack.weightUnit, missing });
    }
    breakdown.push({
      sourceType: "PACKED",
      packedStockId: pack.id,
      preparedIngredientId: null,
      rawIngredientId: null,
      repackedItemId: null,
      costGroup: pack.sourceIngredient.costGroup,
      quantity,
      costAtUse: Math.round(unitCost * quantity),
      stockTaken: taken,
      costTaken: Math.round(unitCost * taken),
    });
  };

  for (const mi of menu.ingredients) {
    const consumed = mi.quantity * transactionQuantity;

    if (mi.sourceType === "RAW" && mi.rawIngredientId) {
      await consumeRaw(mi.rawIngredientId, consumed, isCounted("RAW", mi.rawIngredientId));
    } else if (mi.sourceType === "REPACKED" && mi.repackedItemId) {
      const repacked = await tx.repackedItem.findUnique({
        where: { id: mi.repackedItemId },
        include: {
          sourceIngredient: true,
          ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
          packedStocks: {
            where: { stok: { gt: 0 }, weightPerPack: { gt: 0 } },
            orderBy: [{ packedAt: "asc" }, { createdAt: "asc" }],
            include: PACK_FOR_SALE,
          },
        },
      });
      if (!repacked) continue;

      const counted = repacked.packedStocks.some((pack) => isCounted("PACKED", pack.id));
      let packsNeeded = consumed;
      for (const pack of repacked.packedStocks) {
        if (packsNeeded <= STOCK_TOLERANCE) break;
        const packs = Math.min(packsNeeded, pack.stok);
        await consumePack(pack, packs * pack.weightPerPack, counted);
        packsNeeded -= packs;
      }
      if (packsNeeded > STOCK_TOLERANCE) {
        for (const part of repackComposition(repacked)) {
          await consumeRaw(
            part.rawIngredient.id,
            part.quantity * packsNeeded,
            counted || isCounted("RAW", part.rawIngredient.id)
          );
        }
      }
    } else if (mi.sourceType === "PACKED" && mi.packedStockId) {
      const pack = await tx.packedStock.findUnique({
        where: { id: mi.packedStockId },
        include: PACK_FOR_SALE,
      });
      if (!pack || pack.weightPerPack <= 0) continue;
      await consumePack(pack, consumed, isCounted("PACKED", pack.id));
    } else if (mi.sourceType === "PREPARED" && mi.preparedIngredientId) {
      const prepared = await tx.preparedIngredient.findUnique({
        where: { id: mi.preparedIngredientId },
      });
      if (!prepared) continue;

      const { taken, missing } = takeFrom(
        prepared.stok,
        consumed,
        isCounted("PREPARED", prepared.id)
      );
      const unitCost = await prepUnitCost(tx, prepared);
      const costTaken =
        taken >= prepared.stok && taken > 0
          ? prepared.totalCostBasis
          : Math.round(preparedUnitCostOf(prepared) * taken);
      if (taken > 0) {
        const newStok = prepared.stok - taken;
        const newStatus = derivePrepStockHealth(
          newStok,
          prepared.lowStockThreshold,
          prepared.tanggalExpired
        );
        await tx.preparedIngredient.update({
          where: { id: prepared.id },
          data: {
            stok: newStok,
            totalCostBasis: Math.max(0, prepared.totalCostBasis - costTaken),
            status: newStatus,
          },
        });
        if (newStatus === "LOW_STOCK" || newStatus === "CRITICAL") anyLow = true;
      }
      if (missing > 0) {
        anyLow = true;
        shortages.push({ name: prepared.name, unit: prepared.satuan, missing });
      }
      breakdown.push({
        sourceType: "PREPARED",
        packedStockId: null,
        preparedIngredientId: prepared.id,
        rawIngredientId: null,
        repackedItemId: null,
        costGroup: prepared.costGroup,
        quantity: consumed,
        costAtUse: Math.round(unitCost * consumed),
        stockTaken: taken,
        costTaken,
      });
    }
  }

  return {
    stockLowFlag: anyLow,
    totalCogs: breakdown.reduce((sum, row) => sum + row.costAtUse, 0),
    breakdown,
    shortages,
  };
}

/**
 * Undoes one Transaction's consumption from its own TransactionIngredient
 * snapshot — used when an imported sales period is deleted. Quantities
 * and costs come from the snapshot, not the menu's current recipe, so a
 * recipe edited since the sale doesn't skew the give-back.
 *
 * Gives back what was really taken (`stockTaken`), not what the recipe
 * asked for. Rows saved before that was recorded fall back to the full
 * quantity. Items counted after the sale are left at the counted number.
 */
export async function reverseTransactionEffect(
  tx: TxClient,
  ingredients: {
    sourceType: IngredientSourceType;
    rawIngredientId: string | null;
    repackedItemId: string | null;
    packedStockId: string | null;
    preparedIngredientId: string | null;
    quantity: number;
    costAtUse: number;
    stockTaken: number | null;
    costTaken: number | null;
  }[],
  isCounted: IsCounted = () => false
): Promise<void> {
  for (const row of ingredients) {
    const ing = {
      ...row,
      quantity: row.stockTaken ?? row.quantity,
      costAtUse: row.costTaken ?? row.costAtUse,
    };
    if (ing.quantity <= 0) continue;
    if (ing.rawIngredientId && isCounted("RAW", ing.rawIngredientId)) continue;
    if (ing.packedStockId && isCounted("PACKED", ing.packedStockId)) continue;
    if (ing.preparedIngredientId && isCounted("PREPARED", ing.preparedIngredientId)) continue;

    if (ing.sourceType === "RAW" && ing.rawIngredientId) {
      const raw = await tx.rawIngredient.findUnique({ where: { id: ing.rawIngredientId } });
      if (raw) await moveRawStock(tx, raw, ing.quantity, ing.costAtUse);
    } else if (ing.sourceType === "REPACKED" && ing.repackedItemId) {
      const repacked = await tx.repackedItem.findUnique({
        where: { id: ing.repackedItemId },
        include: {
          sourceIngredient: true,
          ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
        },
      });
      if (!repacked) continue;
      // The snapshot holds one cost for the whole pack; split it back
      // across the blend's sources by each one's share of today's cost
      // (or of quantity, if nothing has a cost yet).
      const parts = repackComposition(repacked).map((part) => ({
        raw: part.rawIngredient,
        qty: part.quantity * ing.quantity,
      }));
      const costs = parts.map((p) => unitCostOf(p.raw) * p.qty);
      const costTotal = costs.reduce((a, b) => a + b, 0);
      const qtyTotal = parts.reduce((a, p) => a + p.qty, 0);
      for (let i = 0; i < parts.length; i++) {
        if (isCounted("RAW", parts[i].raw.id)) continue;
        const share = costTotal > 0 ? costs[i] / costTotal : qtyTotal > 0 ? parts[i].qty / qtyTotal : 0;
        await moveRawStock(tx, parts[i].raw, parts[i].qty, Math.round(ing.costAtUse * share));
      }
    } else if (ing.sourceType === "PACKED" && ing.packedStockId) {
      const packed = await tx.packedStock.findUnique({ where: { id: ing.packedStockId } });
      if (!packed || !packed.weightPerPack) continue;
      await tx.packedStock.update({
        where: { id: packed.id },
        data: { stok: packed.stok + ing.quantity / packed.weightPerPack },
      });
    } else if (ing.sourceType === "PREPARED" && ing.preparedIngredientId) {
      const prepared = await tx.preparedIngredient.findUnique({
        where: { id: ing.preparedIngredientId },
      });
      if (!prepared) continue;
      const newStok = prepared.stok + ing.quantity;
      await tx.preparedIngredient.update({
        where: { id: prepared.id },
        data: {
          stok: newStok,
          totalCostBasis: prepared.totalCostBasis + ing.costAtUse,
          status: derivePrepStockHealth(newStok, prepared.lowStockThreshold, prepared.tanggalExpired),
        },
      });
    }
  }
}
