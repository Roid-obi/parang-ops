import { unitCostOf } from "./recipeCost";
import { convertUnit } from "./unitConversion";

/**
 * The one place the four-level cost hierarchy is defined:
 *
 *   Stock List → Repacked Items → Prep Items → Products
 *
 * Every level is DERIVED from the one above it, at read time. Nothing
 * here is ever written to a column — a stored cost is a copy that goes
 * stale the moment an upstream price is edited, and the whole point of
 * this chain is that correcting one Stock List price re-prices every
 * repack, recipe and product that depends on it.
 *
 * Two figures travel the whole way down, side by side:
 *
 *   reference — what things are PLANNED to cost, from Stock List's own
 *               editable reference price. Always available, even before
 *               anything has been bought.
 *   current   — what things ACTUALLY cost, from real purchase history
 *               (hargaBeli / stok). Zero until the item has been
 *               purchased at least once.
 *
 * Both are carried per BASE UNIT (gram/mL/pcs) rather than per purchase
 * unit, because that's the only denomination every level shares.
 */

export interface CostPair {
  /** Rp per base unit, from Stock List's planned reference price. */
  reference: number;
  /** Rp per base unit, from real purchase cost basis. */
  current: number;
}

const ZERO: CostPair = { reference: 0, current: 0 };

/* ------------------------------------------------------------------ */
/* Level 1 — Stock List                                                */
/* ------------------------------------------------------------------ */

type StockItemCostInput = {
  satuan?: string;
  pricePerUnit?: number | null;
  planningUnit?: string | null;
  weightPerPack?: number | null;
  hargaBeli?: number | null;
  stok: number;
};

/**
 * A Stock List item's cost per BASE unit.
 *
 * `pricePerUnit` is stored per PURCHASE unit (per sack, per box — see
 * the schema's comment on planningUnit), so it's divided back down by
 * `weightPerPack` to reach the base unit. `current` needs no such
 * conversion: hargaBeli and stok are both already base-unit
 * denominated.
 */
export function stockItemCosts(item: StockItemCostInput | null | undefined): CostPair {
  if (!item) return ZERO;

  const perPurchaseUnit = item.pricePerUnit ?? 0;
  const baseUnitsPerPurchaseUnit =
    item.planningUnit && item.weightPerPack && item.weightPerPack > 0 ? item.weightPerPack : 1;

  return {
    reference: perPurchaseUnit / baseUnitsPerPurchaseUnit,
    current: unitCostOf({ hargaBeli: item.hargaBeli ?? null, stok: item.stok }),
  };
}

/* ------------------------------------------------------------------ */
/* Level 2 — Repacked Items                                            */
/* ------------------------------------------------------------------ */

type RepackedItemCostInput = {
  packSize: number;
  sourceIngredient: StockItemCostInput | null | undefined;
};

/**
 * A Repacked Item's cost PER PACK — its source item's base-unit cost
 * times the pack size. A repack doesn't transform or re-price
 * anything; it only re-portions, so the arithmetic really is this
 * simple and there is nothing to store.
 */
export function repackedItemCosts(item: RepackedItemCostInput): CostPair {
  const source = stockItemCosts(item.sourceIngredient);
  return {
    reference: source.reference * item.packSize,
    current: source.current * item.packSize,
  };
}

/* ------------------------------------------------------------------ */
/* Level 3 — Prep Items                                                */
/* ------------------------------------------------------------------ */

type PrepItemIngredientCostInput = {
  sourceType?: "REPACKED" | "RAW";
  repackedItem?: RepackedItemCostInput | null;
  rawIngredient?: StockItemCostInput | null;
  quantity?: number;
};

type PrepItemCostInput = {
  ingredients: PrepItemIngredientCostInput[];
  expectedOutputQty?: number;
};

export interface PrepItemCosts {
  /** Planned cost of one batch (all ingredients). */
  referenceCost: number;
  /** Actual cost of one batch, from purchase history. */
  currentCost: number;
  /** How much one batch yields, in base units. */
  outputQty: number;
  /** Cost to produce one batch — i.e. one yield. Same basis as
   * currentCost; named separately because that's how the recipe is
   * read in practice ("what does a batch of this cost to make"). */
  costPerYield: number;
  /** Current cost of ONE base unit of output — the figure Products
   * multiply by their recipe quantity. */
  costPerBaseUnit: number;
  /** Reference-priced counterpart of costPerBaseUnit. */
  referenceCostPerBaseUnit: number;
}

/**
 * A Prep Item's recipe cost, summed from its Repacked Item and Stock List
 * lines and therefore, transitively, from Stock List.
 */
export function prepItemCosts(item: PrepItemCostInput): PrepItemCosts {
  let referenceCost = 0;
  let currentCost = 0;
  let outputQty = item.expectedOutputQty ?? 1;

  for (const line of item.ingredients) {
    if (line.sourceType === "RAW" || (line.rawIngredient && !line.repackedItem)) {
      if (line.rawIngredient) {
        const source = stockItemCosts(line.rawIngredient);
        const qty = line.quantity ?? 1;
        referenceCost += source.reference * qty;
        currentCost += source.current * qty;
      }
    } else if (line.repackedItem) {
      const packs = line.quantity ?? 1;
      const cost = repackedItemCosts(line.repackedItem);
      referenceCost += cost.reference * packs;
      currentCost += cost.current * packs;
    }
  }

  return {
    referenceCost,
    currentCost,
    outputQty,
    costPerYield: currentCost,
    costPerBaseUnit: outputQty > 0 ? currentCost / outputQty : 0,
    referenceCostPerBaseUnit: outputQty > 0 ? referenceCost / outputQty : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Level 4 — Products                                                  */
/* ------------------------------------------------------------------ */

export interface ProductCosts {
  /** Planned ingredient cost of one serving. */
  referenceCost: number;
  /** Actual ingredient cost of one serving. */
  currentCost: number;
  /** currentCost plus the manual Waste Buffer — what a serving is
   * costed at overall. The buffer stays a separate input (see
   * computeWasteBuffer) so it remains auditable rather than being
   * silently folded into ingredient cost. */
  totalRecipeCost: number;
}

/**
 * A Product's cost, summed from its Prep Item lines. `quantity` is in
 * the prep item's own base unit, so it multiplies the per-base-unit
 * figures directly.
 *
 * Products may only be built from Prep Items — Stock List items and
 * Repacked Items are not selectable (enforced in buildIngredientRows),
 * which is what keeps this level a clean one-hop derivation.
 */
export function productCosts(
  rows: { prep: Pick<PrepItemCosts, "costPerBaseUnit" | "referenceCostPerBaseUnit">; quantity: number }[],
  wasteBufferAmount = 0
): ProductCosts {
  let referenceCost = 0;
  let currentCost = 0;

  for (const row of rows) {
    referenceCost += row.prep.referenceCostPerBaseUnit * row.quantity;
    currentCost += row.prep.costPerBaseUnit * row.quantity;
  }

  return {
    referenceCost,
    currentCost,
    totalRecipeCost: currentCost + wasteBufferAmount,
  };
}

/** Rounds a cost pair to whole Rupiah for display. Kept at the very
 * edge of the chain so intermediate divisions (fractions of a Rupiah
 * per gram) don't accumulate rounding error on the way down. */
export function roundCosts<T extends Record<string, number>>(costs: T): T {
  return Object.fromEntries(
    Object.entries(costs).map(([k, v]) => [k, Math.round(v)])
  ) as T;
}
