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

/** The Stock List fields every cost figure above is derived from —
 * spread into a Prisma `select` wherever a cost is computed. */
export const STOCK_COST_SELECT = {
  stok: true,
  pricePerUnit: true,
  planningUnit: true,
  weightPerPack: true,
  hargaBeli: true,
} as const;

/** A Repacked Item's composition, as selected for costing. Include it
 * as `ingredients: REPACK_COMPOSITION_COST_SELECT` next to
 * `sourceIngredient` — without it a blend is costed as if it were all
 * its primary source. */
export const REPACK_COMPOSITION_COST_SELECT = {
  orderBy: { position: "asc" },
  select: { quantity: true, rawIngredient: { select: STOCK_COST_SELECT } },
} as const;

type RepackedItemCostInput = {
  packSize: number;
  sourceIngredient: StockItemCostInput | null | undefined;
  ingredients?: { quantity: number; rawIngredient: StockItemCostInput | null | undefined }[];
};

/**
 * What one pack of a Repacked Item is made of. Items saved before
 * blends existed (or loaded without their `ingredients`) fall back to
 * "all of it is the primary source", which is exactly what they were.
 */
export function repackComposition<T>(item: {
  packSize: number;
  sourceIngredient: T;
  ingredients?: { quantity: number; rawIngredient: T }[];
}): { quantity: number; rawIngredient: T }[] {
  if (item.ingredients && item.ingredients.length > 0) return item.ingredients;
  return [{ quantity: item.packSize, rawIngredient: item.sourceIngredient }];
}

/**
 * A Repacked Item's cost PER PACK — each composition line's base-unit
 * cost times its quantity, summed. A repack doesn't transform or
 * re-price anything; it only re-portions (and, for a blend, combines),
 * so the arithmetic really is this simple and there is nothing to store.
 */
export function repackedItemCosts(item: RepackedItemCostInput): CostPair {
  let reference = 0;
  let current = 0;
  for (const line of repackComposition(item)) {
    const source = stockItemCosts(line.rawIngredient);
    reference += source.reference * line.quantity;
    current += source.current * line.quantity;
  }
  return { reference, current };
}

type PackedStockCostInput = {
  weightPerPack: number;
  sourceIngredient: StockItemCostInput | null | undefined;
  ingredients?: { quantityPerPack: number; rawIngredient: StockItemCostInput | null | undefined }[];
};

/**
 * A repacking run's cost per unit of its OWN weightUnit (Rp per gram,
 * Rp per mL) — what a Product/Prep Log line consuming "30 g" of it
 * multiplies by. It's the run's frozen composition (PackedStockIngredient)
 * priced at each component's live unit cost, spread over the pack's own
 * weight — which works even when the pack unit differs from its
 * sources' (100 g powder + 50 mL syrup sold as a "150 g" pack). Runs
 * with no snapshot fall back to their one source's unit cost, which is
 * what they always were.
 */
export function packedStockCosts(packed: PackedStockCostInput): CostPair {
  const parts = packed.ingredients ?? [];
  if (parts.length === 0 || packed.weightPerPack <= 0) {
    return stockItemCosts(packed.sourceIngredient);
  }
  let reference = 0;
  let current = 0;
  for (const part of parts) {
    const source = stockItemCosts(part.rawIngredient);
    reference += source.reference * part.quantityPerPack;
    current += source.current * part.quantityPerPack;
  }
  return {
    reference: reference / packed.weightPerPack,
    current: current / packed.weightPerPack,
  };
}

/* ------------------------------------------------------------------ */
/* Level 3 — Prep Items                                                */
/* ------------------------------------------------------------------ */

type PrepItemIngredientCostInput = {
  sourceType?: "REPACKED" | "RAW" | "PREP";
  repackedItem?: RepackedItemCostInput | null;
  rawIngredient?: StockItemCostInput | null;
  sourcePrepItem?: PrepItemCostInput | null;
  sourcePrepItemCosts?: Pick<PrepItemCosts, "costPerBaseUnit" | "referenceCostPerBaseUnit"> | null;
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
 * A Prep Item's recipe cost, summed from its Repacked Item, Stock List,
 * and nested Prep Item lines, transitively from Stock List.
 */
export function prepItemCosts(item: PrepItemCostInput, visited = new Set<any>()): PrepItemCosts {
  let referenceCost = 0;
  let currentCost = 0;
  let outputQty = item.expectedOutputQty ?? 1;

  for (const line of item.ingredients) {
    if (line.sourceType === "RAW" || (line.rawIngredient && !line.repackedItem && !line.sourcePrepItem)) {
      if (line.rawIngredient) {
        const source = stockItemCosts(line.rawIngredient);
        const qty = line.quantity ?? 1;
        referenceCost += source.reference * qty;
        currentCost += source.current * qty;
      }
    } else if (line.sourceType === "PREP" || line.sourcePrepItem || line.sourcePrepItemCosts) {
      const qty = line.quantity ?? 1;
      if (line.sourcePrepItemCosts) {
        referenceCost += (line.sourcePrepItemCosts.referenceCostPerBaseUnit || 0) * qty;
        currentCost += (line.sourcePrepItemCosts.costPerBaseUnit || 0) * qty;
      } else if (line.sourcePrepItem && !visited.has(line.sourcePrepItem)) {
        visited.add(line.sourcePrepItem);
        const subCosts = prepItemCosts(line.sourcePrepItem, visited);
        referenceCost += subCosts.referenceCostPerBaseUnit * qty;
        currentCost += subCosts.costPerBaseUnit * qty;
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
