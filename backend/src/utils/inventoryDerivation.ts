import { computeStockHealth } from "./stockHealth";

interface BatchLike {
  quantityRemaining: number;
  unitCost: number;
  expiryDate: Date | null;
}

export interface DerivedInventoryStats {
  currentStock: number;
  weightedAverageUnitCost: number | null;
  totalValue: number;
  status: "HEALTHY" | "MONITORING" | "LOW_STOCK" | "CRITICAL";
  nearestExpiryDate: Date | null;
}

/**
 * InventoryItem never stores currentStock / weightedAverageUnitCost /
 * status as writable columns — per spec §1.3, they're derived from
 * the batch set every time. This function is the one place that
 * derivation happens, so Stock List, Stock Purchase, and every other
 * module reads consistent numbers rather than each recomputing its
 * own version.
 *
 * "Active" batches = quantityRemaining > 0 AND not expired. Expired
 * batches with remaining quantity still exist (they need to be
 * written off via Waste Entry, a later module) but are excluded from
 * the "available" stock figure — matches the spec's Stock List edge
 * case for fully-expired items.
 */
export function deriveInventoryStats(
  batches: BatchLike[],
  lowStockThreshold: number
): DerivedInventoryStats {
  const now = Date.now();
  const activeBatches = batches.filter((b) => {
    const isExpired = b.expiryDate ? b.expiryDate.getTime() <= now : false;
    return b.quantityRemaining > 0 && !isExpired;
  });

  const currentStock = activeBatches.reduce(
    (sum, b) => sum + b.quantityRemaining,
    0
  );

  const totalCostBasis = activeBatches.reduce(
    (sum, b) => sum + b.quantityRemaining * b.unitCost,
    0
  );

  const weightedAverageUnitCost =
    currentStock > 0 ? totalCostBasis / currentStock : null;

  const totalValue = weightedAverageUnitCost
    ? Math.round(currentStock * weightedAverageUnitCost)
    : 0;

  const expiryDates = activeBatches
    .map((b) => b.expiryDate)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  const nearestExpiryDate = expiryDates[0] ?? null;

  const status = currentStock === 0
    ? "CRITICAL" // zero is always critical regardless of threshold math (spec §2.1 edge case)
    : computeStockHealth(currentStock, lowStockThreshold, nearestExpiryDate);

  return {
    currentStock,
    weightedAverageUnitCost,
    totalValue,
    status,
    nearestExpiryDate,
  };
}
