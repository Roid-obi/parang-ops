import { RawIngredient, PreparedIngredient, PackedStock } from "@prisma/client";

/**
 * Unit cost of a raw ingredient, derived from its purchase price over
 * its current stock on hand (hargaBeli / stok). The RawIngredient
 * model doesn't separately track "quantity originally purchased" vs.
 * current stock, so this is an approximation — good enough for the
 * prototype's live cost preview, but worth revisiting if precise
 * purchase-batch costing is needed later.
 */
export function unitCostOf(ingredient: Pick<RawIngredient, "hargaBeli" | "stok">): number {
  if (!ingredient.hargaBeli || !ingredient.stok) return 0;
  return ingredient.hargaBeli / ingredient.stok;
}

/**
 * Unit cost of a packed stock item, PER UNIT OF ITS OWN weightUnit
 * (e.g. Rp per gram, Rp per mL) — NOT per pack. A repack doesn't
 * transform or re-price anything, so a pack's per-gram cost is just
 * its source raw ingredient's own current per-gram cost (unitCostOf).
 * This is what lets a Menu/Prep Log ingredient row say "30 mL of Milk"
 * and have that cost correctly, without PackedStock needing its own
 * cost-basis field.
 */
export function packedUnitCostOf(
  sourceIngredient: Pick<RawIngredient, "hargaBeli" | "stok">
): number {
  return unitCostOf(sourceIngredient);
}

/**
 * Unit cost of a prepared ingredient, using perpetual weighted-average
 * costing: totalCostBasis is the Rp value of raw-ingredient cost
 * currently embodied in `stok` (credited by Prep Log batches, debited
 * as it's consumed by sales/waste/etc — see transactionStock.ts and
 * prepLogStock.ts). Unlike a raw ingredient's purchase price, this
 * cost changes automatically as batches with different input costs
 * are produced and consumed.
 */
export function preparedUnitCostOf(
  prepared: Pick<PreparedIngredient, "totalCostBasis" | "stok">
): number {
  if (!prepared.totalCostBasis || !prepared.stok) return 0;
  return prepared.totalCostBasis / prepared.stok;
}

/**
 * Cost contributed by a single recipe ingredient row: unit cost times
 * the quantity used in the recipe. Rounded to the nearest Rupiah since
 * currency amounts are stored as Int.
 */
export function computeIngredientCost(
  ingredient: Pick<RawIngredient, "hargaBeli" | "stok">,
  quantityUsed: number
): number {
  return Math.round(unitCostOf(ingredient) * quantityUsed);
}

/**
 * Profitability Analysis block shown in the New/Edit Recipe modal:
 * margin = selling price - total COGS, cost % = total COGS / selling
 * price * 100. Mirrors deriveStockStatus.ts in spirit — one canonical
 * place for a derived-value calculation used on both create and update.
 */
export function computeProfitability(sellingPrice: number, totalCogs: number) {
  const margin = sellingPrice - totalCogs;
  const costPercentage =
    sellingPrice > 0 ? Math.round((totalCogs / sellingPrice) * 1000) / 10 : 0;
  return { margin, costPercentage };
}
