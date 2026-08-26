import { Prisma, RawIngredientCostGroup, IngredientSourceType } from "@prisma/client";
import { derivePrepStockHealth } from "./stockStatus";
import { unitCostOf, preparedUnitCostOf } from "./recipeCost";

type TxClient = Prisma.TransactionClient;

export interface IngredientCostBreakdownRow {
  sourceType: IngredientSourceType;
  packedStockId: string | null;
  preparedIngredientId: string | null;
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
 *    comes from the pack's source RawIngredient's current unit cost —
 *    a repack doesn't re-price anything, so this is the same cost a
 *    Menu ingredient row shows in the modal's live preview.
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

    if (mi.sourceType === "PACKED" && mi.packedStockId) {
      const packedStock = await tx.packedStock.findUnique({
        where: { id: mi.packedStockId },
        include: { sourceIngredient: true },
      });
      if (!packedStock) continue;

      const costAtUse = Math.round(unitCostOf(packedStock.sourceIngredient) * consumed);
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
        costGroup: prepared.costGroup,
        quantity: consumed,
        costAtUse,
      });
    }
  }

  return { stockLowFlag: anyLow, totalCogs, breakdown };
}
