import { Prisma } from "@prisma/client";
import { derivePrepStockHealth } from "./stockStatus";
import { unitCostOf } from "./recipeCost";
import { packedStockCosts } from "./costing";

type TxClient = Prisma.TransactionClient;

export interface PrepLogInputBreakdownRow {
  sourceType: "REPACKED" | "RAW" | "PREP";
  packedStockId?: string;
  rawIngredientId?: string;
  preparedIngredientId?: string;
  costAtUse: number;
}

export interface PrepLogInputRow {
  sourceType?: "REPACKED" | "RAW" | "PREP";
  packedStockId?: string;
  rawIngredientId?: string;
  preparedIngredientId?: string;
  quantity: number;
  /** The cost snapshot saved when the batch was logged. On reversal
   * (direction -1) a PREP input gives back exactly this much cost basis,
   * rather than re-deriving it from a pool whose average has since moved
   * — or that was used up, leaving an average of 0. */
  costAtUse?: number;
}

export interface PrepLogInputEffectResult {
  /** Total Rp cost of the ingredients consumed by this batch — this is what
   * gets credited onto the output PreparedIngredient's totalCostBasis
   * (see prepLogController.ts), implementing weighted-average costing
   * for the prepared pool. */
  totalRawCost: number;
  /** Per-ingredient cost snapshot, persisted onto each
   * PreparationLogIngredient row so usage history shows real cost,
   * not just quantity. */
  breakdown: PrepLogInputBreakdownRow[];
  /** The primary (first) input's source RawIngredient — used to
   * derive the card/log's stockCategory/subKategori snapshot ("derived
   * from the stock list data"), or null if there were no inputs. */
  primarySourceIngredient: { stockCategory: string | null; subKategori: string | null } | null;
}

/**
 * Implements the Deduction Rule: decrements each input PackedStock's
 * pack count (`stok`), RawIngredient's actual `stok`, or PreparedIngredient's `stok`
 * by the quantity consumed, and reports the cost consumed so the caller can credit it
 * onto the resulting PreparedIngredient and snapshot it per input row.
 *
 * Direction -1 reverses a previously-applied deduction (used when
 * editing/deleting a log).
 */
export async function applyPrepLogInputEffect(
  tx: TxClient,
  inputs: PrepLogInputRow[],
  direction: 1 | -1 = 1
): Promise<PrepLogInputEffectResult> {
  let totalRawCost = 0;
  const breakdown: PrepLogInputBreakdownRow[] = [];
  let primarySourceIngredient: { stockCategory: string | null; subKategori: string | null } | null =
    null;

  for (const [index, input] of inputs.entries()) {
    if (input.sourceType === "RAW" || (!input.packedStockId && !input.preparedIngredientId && input.rawIngredientId)) {
      const rawIngredient = await tx.rawIngredient.findUnique({
        where: { id: input.rawIngredientId },
        select: { id: true, hargaBeli: true, stok: true, stockCategory: true, subKategori: true },
      });
      if (!rawIngredient) continue;

      if (index === 0) {
        primarySourceIngredient = {
          stockCategory: rawIngredient.stockCategory,
          subKategori: rawIngredient.subKategori,
        };
      }

      const unitCost = unitCostOf(rawIngredient);
      const costAtUse = Math.round(unitCost * input.quantity);
      totalRawCost += costAtUse;
      breakdown.push({ sourceType: "RAW", rawIngredientId: input.rawIngredientId, costAtUse });

      const newStok = Math.max(0, rawIngredient.stok - direction * input.quantity);
      const newHargaBeli = Math.max(0, (rawIngredient.hargaBeli ?? 0) - direction * costAtUse);
      await tx.rawIngredient.update({
        where: { id: rawIngredient.id },
        data: { stok: newStok, hargaBeli: newHargaBeli },
      });
    } else if (input.sourceType === "PREP" || (!input.packedStockId && !input.rawIngredientId && input.preparedIngredientId)) {
      // The pool can be gone (FK is SET NULL) — findUnique rejects an undefined id.
      if (!input.preparedIngredientId) continue;
      const prepStock = await tx.preparedIngredient.findUnique({
        where: { id: input.preparedIngredientId },
        select: { id: true, name: true, stok: true, totalCostBasis: true, stockCategory: true, subKategori: true, lowStockThreshold: true, tanggalExpired: true },
      });
      if (!prepStock) continue;

      if (index === 0) {
        primarySourceIngredient = {
          stockCategory: prepStock.stockCategory,
          subKategori: prepStock.subKategori,
        };
      }

      const unitCost = prepStock.stok > 0 ? prepStock.totalCostBasis / prepStock.stok : 0;
      const costAtUse =
        direction === -1 && input.costAtUse != null
          ? input.costAtUse
          : Math.round(unitCost * input.quantity);
      totalRawCost += costAtUse;
      breakdown.push({ sourceType: "PREP", preparedIngredientId: input.preparedIngredientId, costAtUse });

      const newStok = Math.max(0, prepStock.stok - direction * input.quantity);
      const newCostBasis = Math.max(0, prepStock.totalCostBasis - direction * costAtUse);
      const newStatus = derivePrepStockHealth(newStok, prepStock.lowStockThreshold, prepStock.tanggalExpired);
      await tx.preparedIngredient.update({
        where: { id: prepStock.id },
        data: { stok: newStok, totalCostBasis: newCostBasis, status: newStatus },
      });
    } else if (input.packedStockId) {
      const packedStock = await tx.packedStock.findUnique({
        where: { id: input.packedStockId },
        include: {
          sourceIngredient: { select: { hargaBeli: true, stok: true, stockCategory: true, subKategori: true } },
          ingredients: { select: { quantityPerPack: true, rawIngredient: { select: { hargaBeli: true, stok: true } } } },
        },
      });
      if (!packedStock) continue;

      if (index === 0) {
        primarySourceIngredient = {
          stockCategory: packedStock.sourceIngredient.stockCategory,
          subKategori: packedStock.sourceIngredient.subKategori,
        };
      }

      const weightConsumed = input.quantity * packedStock.weightPerPack;
      // What the pack cost when it was made: its source may be used up by
      // now, and would make the batch look free.
      const costAtUse = Math.round(
        packedStock.costPerPack != null
          ? packedStock.costPerPack * input.quantity
          : packedStockCosts(packedStock).current * weightConsumed
      );
      totalRawCost += costAtUse;
      breakdown.push({ sourceType: "REPACKED", packedStockId: input.packedStockId, costAtUse });

      const newStok = Math.max(0, packedStock.stok - direction * input.quantity);
      await tx.packedStock.update({
        where: { id: packedStock.id },
        data: { stok: newStok },
      });
    }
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
