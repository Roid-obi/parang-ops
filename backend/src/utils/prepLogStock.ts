import { Prisma } from "@prisma/client";
import { derivePrepStockHealth } from "./stockStatus";
import { unitCostOf } from "./recipeCost";

type TxClient = Prisma.TransactionClient;

export interface PrepLogInputBreakdownRow {
  packedStockId: string;
  costAtUse: number;
}

export interface PrepLogInputEffectResult {
  /** Total Rp cost of the packs consumed by this batch — this is what
   * gets credited onto the output PreparedIngredient's totalCostBasis
   * (see prepLogController.ts), implementing weighted-average costing
   * for the prepared pool. */
  totalRawCost: number;
  /** Per-ingredient cost snapshot, persisted onto each
   * PreparationLogIngredient row (mirrors TransactionIngredient's
   * costAtUse) so a repacked item's usage history shows real cost,
   * not just quantity. */
  breakdown: PrepLogInputBreakdownRow[];
  /** The primary (first) input's source RawIngredient — used to
   * derive the card/log's stockCategory/subKategori snapshot ("derived
   * from the stock list data"), or null if there were no inputs. */
  primarySourceIngredient: { stockCategory: string | null; subKategori: string | null } | null;
}

/**
 * Implements the Deduction Rule: decrements each input PackedStock's
 * pack count (`stok`) by the quantity (packs) consumed, and reports
 * the cost consumed (both a total and a per-input breakdown) so the
 * caller can credit it onto the resulting PreparedIngredient and
 * snapshot it per input row.
 *
 * Cost is derived from the pack's SOURCE RawIngredient's current
 * per-unit cost (unitCostOf) × (quantity in packs × weightPerPack)
 * — a repack doesn't transform or re-price anything, so a pack's cost
 * is just its source ingredient's own cost. This only touches
 * PackedStock.stok, never RawIngredient.stok again: the raw ingredient
 * was already deducted once, at repack time.
 *
 * Direction -1 reverses a previously-applied deduction (used when
 * editing/deleting a log).
 */
export async function applyPrepLogInputEffect(
  tx: TxClient,
  inputs: { packedStockId: string; quantity: number }[],
  direction: 1 | -1 = 1
): Promise<PrepLogInputEffectResult> {
  let totalRawCost = 0;
  const breakdown: PrepLogInputBreakdownRow[] = [];
  let primarySourceIngredient: { stockCategory: string | null; subKategori: string | null } | null =
    null;

  for (const [index, input] of inputs.entries()) {
    const packedStock = await tx.packedStock.findUnique({
      where: { id: input.packedStockId },
      include: { sourceIngredient: { select: { hargaBeli: true, stok: true, stockCategory: true, subKategori: true } } },
    });
    if (!packedStock) continue;

    if (index === 0) {
      primarySourceIngredient = {
        stockCategory: packedStock.sourceIngredient.stockCategory,
        subKategori: packedStock.sourceIngredient.subKategori,
      };
    }

    const weightConsumed = input.quantity * packedStock.weightPerPack;
    const costAtUse = Math.round(unitCostOf(packedStock.sourceIngredient) * weightConsumed);
    totalRawCost += costAtUse;
    breakdown.push({ packedStockId: input.packedStockId, costAtUse });

    const newStok = Math.max(0, packedStock.stok - direction * input.quantity);
    await tx.packedStock.update({
      where: { id: packedStock.id },
      data: { stok: newStok },
    });
  }

  return { totalRawCost, breakdown, primarySourceIngredient };
}

/**
 * Implements the Yield Conversion Rule's storage side: credits (or,
 * with direction -1, debits) a PreparedIngredient's stock and cost
 * basis. `outputQuantity` is the batch's measured Total Output
 * Quantity; `rawCost` is the Rp cost of the packs consumed to produce
 * it (from applyPrepLogInputEffect). Stock and cost basis are both
 * clamped at 0 rather than going negative.
 */
export async function applyPreparedIngredientYield(
  tx: TxClient,
  preparedIngredientId: string,
  outputQuantity: number,
  rawCost: number,
  direction: 1 | -1 = 1
) {
  const prepared = await tx.preparedIngredient.findUnique({
    where: { id: preparedIngredientId },
  });
  if (!prepared) return;

  const newStok = Math.max(0, prepared.stok + direction * outputQuantity);
  const newCostBasis = Math.max(0, prepared.totalCostBasis + direction * rawCost);
  const newStatus = derivePrepStockHealth(newStok, prepared.lowStockThreshold, prepared.tanggalExpired);

  await tx.preparedIngredient.update({
    where: { id: preparedIngredientId },
    data: { stok: newStok, totalCostBasis: newCostBasis, status: newStatus },
  });
}
