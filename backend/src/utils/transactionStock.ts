import { Prisma, RawIngredient, RawIngredientCostGroup, IngredientSourceType } from "@prisma/client";
import { comparableLowStockThreshold, derivePrepStockHealth, deriveStockStatus } from "./stockStatus";
import { unitCostOf, preparedUnitCostOf } from "./recipeCost";
import { packedStockCosts, repackComposition } from "./costing";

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
  }));
}

export interface IngredientCostBreakdownRow {
  sourceType: IngredientSourceType;
  packedStockId: string | null;
  preparedIngredientId: string | null;
  repackedItemId?: string | null;
  rawIngredientId?: string | null;
  costGroup: RawIngredientCostGroup;
  quantity: number;
  costAtUse: number;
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
 *  - REPACKED: the quantity is in packs; every source in the Repacked
 *    Item's composition is drawn down by its own share of those packs.
 *  - PREPARED: unchanged — decrements the PreparedIngredient's own
 *    stock and weighted-average cost basis.
 * This is what makes "a sale reaches through a packed or prepared
 * ingredient down to decrement its stock" real.
 *
 * Every transaction category (SALE, CALIBRATION, INTERNAL, WASTE)
 * consumes ingredients the same way; only the revenue side differs,
 * which the caller handles.
 *
 * Since transactions are never edited or deleted (see the Transaction
 * model's comment), this only needs to apply in the forward
 * direction — there's no reverse-on-delete case to handle here.
 */
export async function applyTransactionEffect(
  tx: TxClient,
  menuId: string,
  transactionQuantity: number
): Promise<TransactionEffectResult> {
  const menu = await tx.menu.findUnique({
    where: { id: menuId },
    include: { ingredients: true },
  });
  if (!menu) {
    return { stockLowFlag: false, totalCogs: 0, breakdown: [] };
  }

  let anyLow = false;
  let totalCogs = 0;
  const breakdown: IngredientCostBreakdownRow[] = [];

  for (const mi of menu.ingredients) {
    const consumed = mi.quantity * transactionQuantity;

    if (mi.sourceType === "RAW" && mi.rawIngredientId) {
      const raw = await tx.rawIngredient.findUnique({
        where: { id: mi.rawIngredientId },
      });
      if (!raw) continue;

      const costAtUse = Math.round(unitCostOf(raw) * consumed);
      const newStok = await moveRawStock(tx, raw, -consumed, -costAtUse);

      if (newStok <= raw.lowStockThreshold) anyLow = true;
      totalCogs += costAtUse;
      breakdown.push({
        sourceType: "RAW",
        packedStockId: null,
        preparedIngredientId: null,
        rawIngredientId: raw.id,
        repackedItemId: null,
        costGroup: raw.costGroup,
        quantity: consumed,
        costAtUse,
      });
    } else if (mi.sourceType === "REPACKED" && mi.repackedItemId) {
      const repacked = await tx.repackedItem.findUnique({
        where: { id: mi.repackedItemId },
        include: {
          sourceIngredient: true,
          ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
        },
      });
      if (!repacked) continue;

      // `consumed` is in packs; a blend draws each of its sources down
      // by that source's own share of the pack.
      let rawCost = 0;
      for (const part of repackComposition(repacked)) {
        const raw = part.rawIngredient;
        const rawConsumed = part.quantity * consumed;
        const partCost = unitCostOf(raw) * rawConsumed;
        rawCost += partCost;
        const newStok = await moveRawStock(tx, raw, -rawConsumed, -Math.round(partCost));

        if (newStok <= raw.lowStockThreshold) anyLow = true;
      }

      const costAtUse = Math.round(rawCost);
      totalCogs += costAtUse;
      breakdown.push({
        sourceType: "REPACKED",
        packedStockId: null,
        preparedIngredientId: null,
        rawIngredientId: null,
        repackedItemId: repacked.id,
        costGroup: repacked.sourceIngredient.costGroup,
        quantity: consumed,
        costAtUse,
      });
    } else if (mi.sourceType === "PACKED" && mi.packedStockId) {
      const packedStock = await tx.packedStock.findUnique({
        where: { id: mi.packedStockId },
        include: { sourceIngredient: true, ingredients: { include: { rawIngredient: true } } },
      });
      if (!packedStock) continue;

      const costAtUse = Math.round(packedStockCosts(packedStock).current * consumed);
      const packsConsumed = consumed / packedStock.weightPerPack;
      const newStok = Math.max(0, packedStock.stok - packsConsumed);

      await tx.packedStock.update({
        where: { id: packedStock.id },
        data: { stok: newStok },
      });

      // PackedStock has no low-stock trigger of its own (it's a
      // portioning view, not a planned stock pool) — "low" here means
      // the pack has run out, which is the closest equivalent.
      if (newStok <= 0) anyLow = true;
      totalCogs += costAtUse;
      breakdown.push({
        sourceType: "PACKED",
        packedStockId: packedStock.id,
        preparedIngredientId: null,
        rawIngredientId: null,
        repackedItemId: null,
        costGroup: packedStock.sourceIngredient.costGroup,
        quantity: consumed,
        costAtUse,
      });
    } else if (mi.sourceType === "PREPARED" && mi.preparedIngredientId) {
      const prepared = await tx.preparedIngredient.findUnique({
        where: { id: mi.preparedIngredientId },
      });
      if (!prepared) continue;

      const costAtUse = Math.round(preparedUnitCostOf(prepared) * consumed);
      const newStok = Math.max(0, prepared.stok - consumed);
      const newCostBasis = Math.max(0, prepared.totalCostBasis - costAtUse);
      const newStatus = derivePrepStockHealth(
        newStok,
        prepared.lowStockThreshold,
        prepared.tanggalExpired
      );

      await tx.preparedIngredient.update({
        where: { id: prepared.id },
        data: { stok: newStok, totalCostBasis: newCostBasis, status: newStatus },
      });

      if (newStatus === "LOW_STOCK" || newStatus === "CRITICAL") anyLow = true;
      totalCogs += costAtUse;
      breakdown.push({
        sourceType: "PREPARED",
        packedStockId: null,
        preparedIngredientId: prepared.id,
        rawIngredientId: null,
        repackedItemId: null,
        costGroup: prepared.costGroup,
        quantity: consumed,
        costAtUse,
      });
    }
  }

  return { stockLowFlag: anyLow, totalCogs, breakdown };
}

/**
 * Undoes one Transaction's consumption from its own TransactionIngredient
 * snapshot — used when an imported sales period is deleted. Quantities
 * and costs come from the snapshot, not the menu's current recipe, so a
 * recipe edited since the sale doesn't skew the give-back.
 *
 * One limit to know: consumption clamps stock at 0, so if a sale took
 * more than was on hand, giving the full snapshot back leaves stock a
 * little higher than before that sale. That only happens when stock was
 * already wrong (sold more than the system knew existed).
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
  }[]
): Promise<void> {
  for (const ing of ingredients) {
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
