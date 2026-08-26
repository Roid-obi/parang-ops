import { StockHealth } from "@prisma/client";

/**
 * DEFAULT_MULTIPLIERS mirrors the spec exactly: critical/low/monitoring
 * bands are expressed as multiples of an item's lowStockThreshold.
 * A per-category override table can be layered on top of this later
 * (spec §3.2) — none exists yet, so every item uses these defaults.
 */
const DEFAULT_MULTIPLIERS = {
  critical: 0.5,
  low: 1.0,
  monitoring: 2.0,
};

/**
 * The ONE function every module calls to render a status badge —
 * Stock List, Stock Purchase, Repacked Stock, Preparation Log, Stock
 * Status Overview. No module defines its own status logic (spec §3.2).
 */
export function computeStockHealth(
  quantity: number,
  lowStockThreshold: number,
  nearestExpiryDate?: Date | null,
  multipliers = DEFAULT_MULTIPLIERS
): StockHealth {
  const now = new Date();

  if (nearestExpiryDate && nearestExpiryDate.getTime() <= now.getTime()) {
    return "CRITICAL";
  }

  if (quantity <= lowStockThreshold * multipliers.critical) {
    return "CRITICAL";
  }
  if (quantity <= lowStockThreshold * multipliers.low) {
    return "LOW_STOCK";
  }
  if (quantity <= lowStockThreshold * multipliers.monitoring) {
    return "MONITORING";
  }
  return "HEALTHY";
}
