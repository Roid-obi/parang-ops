import { getUnitConversionFactor } from "./unitConversion";

export type StockTier = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

/**
 * A RawIngredient's `lowStockThreshold` is normally in the same unit
 * as `stok` — but the Add New Stock modal lets Trigger Level be
 * expressed in either Base Unit or Purchase Unit, toggled explicitly
 * via `lowStockThresholdUnit` (click the unit label, not a dropdown).
 * Converts using the stored `weightPerPack`/`weightPerPackUnit` (e.g.
 * "2 pack" × "250 gram/pack" = a real, comparable "500 gram"). If the
 * units don't strictly match, it tries to use standard metric conversions
 * (e.g. "kg" -> "gram"). If no conversion factor exists, it returns 0
 * (the threshold-based tier just won't fire — only genuine zero stock
 * flags as low). Mirrors the backend's own comparableLowStockThreshold
 * (utils/stockStatus.ts) — see its comment for the full reasoning.
 */
export function comparableLowStockThreshold(
  lowStockThreshold: number,
  ingredient: {
    planningUnit?: string | null;
    weightPerPack?: number | null;
    weightPerPackUnit?: string | null;
    satuan?: string;
    lowStockThresholdUnit?: "BASE" | "PURCHASE" | null;
  }
): number {
  if (!ingredient.planningUnit) return lowStockThreshold;
  if (ingredient.lowStockThresholdUnit === "BASE") return lowStockThreshold;

  if (ingredient.weightPerPackUnit && ingredient.satuan && ingredient.weightPerPack) {
    const factor = getUnitConversionFactor(ingredient.weightPerPackUnit, ingredient.satuan);
    if (factor !== null) {
      return lowStockThreshold * ingredient.weightPerPack * factor;
    }
  }

  return 0;
}

/**
 * The Stock Purchase page's stock-status rule, stated explicitly in
 * the spec: stok > trigger → In Stock; stok <= trigger (but > 0) →
 * Low Stock; stok === 0 → Out of Stock. This is quantity-only (no
 * expiry), and deliberately separate from `RawIngredient.status`
 * (which folds "low" and "zero" into one LOW_STOCK bucket and also
 * factors in expiry — that field still drives Stock List's coloring
 * and the Sales Log's low-stock flag). Kept as a pure function so it
 * can run entirely client-side from data already on the ingredient.
 * Pass the ingredient's `lowStockThreshold` through
 * `comparableLowStockThreshold` first if it might have a
 * `planningUnit` set.
 */
export function deriveStockTier(stok: number, lowStockThreshold: number): StockTier {
  if (stok <= 0) return "OUT_OF_STOCK";
  if (stok <= lowStockThreshold) return "LOW_STOCK";
  return "IN_STOCK";
}

export const STOCK_TIER_LABELS: Record<StockTier, string> = {
  IN_STOCK: "IN STOCK",
  LOW_STOCK: "LOW STOCK",
  OUT_OF_STOCK: "OUT OF STOCK",
};

export const STOCK_TIER_CLASSNAMES: Record<StockTier, string> = {
  IN_STOCK: "bg-status-instockBg text-status-instock",
  LOW_STOCK: "bg-amber-100 text-amber-700",
  OUT_OF_STOCK: "bg-status-lowBg text-status-low",
};
