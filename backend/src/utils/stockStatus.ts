import { StockStatus, PrepStockHealth } from "@prisma/client";

const EXPIRY_WARNING_DAYS = 3; // days before expiry to flag as low/at-risk
const DEFAULT_LOW_STOCK_THRESHOLD = 2;

/**
 * A RawIngredient's `lowStockThreshold` is normally in the same unit
 * as `stok` (both default to `satuan`) — but the Add New Stock modal
 * lets the user express Trigger Level in either Base Unit (`satuan`)
 * or Purchase Unit (`planningUnit`), toggled explicitly via
 * `lowStockThresholdUnit` (clicking the unit label itself, not a
 * dropdown — see that field's own schema comment). Comparing a
 * pack-denominated threshold directly against a gram-denominated
 * `stok` would be meaningless — so whenever the threshold is
 * expressed in the Purchase Unit, this converts it using the stored
 * `weightPerPack`/`weightPerPackUnit` (e.g. "2 pack" × "250 gram/pack"
 * = a real, comparable "500 gram"), as long as `weightPerPackUnit`
 * matches `satuan` exactly. If it doesn't match (or wasn't filled in),
 * there's no general unit-conversion table to fall back on (no "1 kg =
 * 1000 gram" logic here), so this returns 0 instead — meaning the
 * threshold-based LOW_STOCK tier just won't fire for that ingredient;
 * it'll only ever flag as low when it's genuinely out (stok <= 0) or
 * expired. When the threshold is already in the Base Unit, no
 * conversion is needed at all.
 */
export function comparableLowStockThreshold(
  lowStockThreshold: number | undefined,
  ingredient: {
    planningUnit?: string | null;
    weightPerPack?: number | null;
    weightPerPackUnit?: string | null;
    satuan?: string;
    lowStockThresholdUnit?: "BASE" | "PURCHASE" | null;
  }
): number | undefined {
  // No Purchase Unit at all (old data predating this modal's rebuild)
  // — nothing to convert from either way.
  if (!ingredient.planningUnit) return lowStockThreshold;
  if (lowStockThreshold === undefined) return undefined;
  // Already expressed in the Base Unit — same unit stok is in, so no
  // conversion needed.
  if (ingredient.lowStockThresholdUnit === "BASE") return lowStockThreshold;

  const unitsMatch =
    ingredient.weightPerPackUnit &&
    ingredient.satuan &&
    ingredient.weightPerPackUnit.trim().toLowerCase() === ingredient.satuan.trim().toLowerCase();

  if (unitsMatch && ingredient.weightPerPack) {
    return lowStockThreshold * ingredient.weightPerPack;
  }
  return 0;
}

/**
 * Derives the current stock status of an ingredient based on quantity
 * on hand, its own low-stock threshold, and expiry date. The threshold
 * is per-ingredient (set manually by the user in the New Ingredient
 * form) since different ingredients naturally deplete at different
 * rates and a single global cutoff doesn't make sense across all of
 * them. Called on create/update so the frontend always receives a
 * status the badge can render directly. Callers with a RawIngredient
 * that has a `planningUnit` should pass the threshold through
 * `comparableLowStockThreshold` first — see that function's comment.
 */
export function deriveStockStatus(
  stok: number,
  tanggalExpired?: Date | null,
  lowStockThreshold: number = DEFAULT_LOW_STOCK_THRESHOLD
): StockStatus {
  const now = new Date();

  if (tanggalExpired && tanggalExpired.getTime() <= now.getTime()) {
    return "EXPIRED";
  }

  if (stok <= lowStockThreshold) {
    return "LOW_STOCK";
  }

  if (tanggalExpired) {
    const daysToExpiry =
      (tanggalExpired.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    if (daysToExpiry <= EXPIRY_WARNING_DAYS) {
      return "LOW_STOCK";
    }
  }

  return "IN_STOCK";
}

/**
 * The Stock Purchase page's stock-status rule (mirrors the frontend's
 * own utils/stockTier.ts exactly — kept as two separate small
 * implementations rather than a shared package, since this app has no
 * shared code boundary between frontend/backend): stok > trigger →
 * IN_STOCK; stok <= trigger (but > 0) → LOW_STOCK; stok === 0 →
 * OUT_OF_STOCK. Used by the Dashboard's Stock Alerts KPI, which the
 * spec is explicit should use this LOW/OUT tiering — not the blended
 * StockStatus enum (which also folds in expiry) or PrepStockHealth
 * (a different model's 4-tier scale entirely).
 */
export function deriveStockTier(
  stok: number,
  lowStockThreshold: number
): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (stok <= 0) return "OUT_OF_STOCK";
  if (stok <= lowStockThreshold) return "LOW_STOCK";
  return "IN_STOCK";
}

/**
 * Derives the 4-tier health badge shown on a Prep Stock card, relative
 * to the ingredient's own low-stock trigger (`lowStockThreshold`):
 *  - CRITICAL:   expired, or stock at/below half the trigger
 *  - LOW_STOCK:  stock at/below the trigger
 *  - MONITORING: stock above the trigger but below a comfortable buffer
 *  - HEALTHY:    comfortably above the trigger
 *
 * These exact multipliers (0.5x / 1x / 2x the trigger) are a
 * reasonable default, not something dictated by the reference design —
 * worth tuning per real usage patterns once there's live data to look at.
 */
export function derivePrepStockHealth(
  stok: number,
  lowStockThreshold: number = DEFAULT_LOW_STOCK_THRESHOLD,
  tanggalExpired?: Date | null
): PrepStockHealth {
  const now = new Date();
  if (tanggalExpired && tanggalExpired.getTime() <= now.getTime()) {
    return "CRITICAL";
  }
  if (stok <= lowStockThreshold * 0.5) {
    return "CRITICAL";
  }
  if (stok <= lowStockThreshold) {
    return "LOW_STOCK";
  }
  if (stok <= lowStockThreshold * 2) {
    return "MONITORING";
  }
  return "HEALTHY";
}
