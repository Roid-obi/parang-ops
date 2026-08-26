import { RawIngredientCostGroup } from "./ingredient";

/** 4-tier stock health for a Prep Stock card, replacing the plain
 * 3-tier StockStatus used elsewhere — this pool needed more
 * granularity for "trending toward low" vs. "needs action now." */
export type PrepStockHealth = "HEALTHY" | "MONITORING" | "LOW_STOCK" | "CRITICAL";

export const PREP_STOCK_HEALTH_LABELS: Record<PrepStockHealth, string> = {
  HEALTHY: "Healthy",
  MONITORING: "Monitoring",
  LOW_STOCK: "Low Stock",
  CRITICAL: "Critical",
};

export const PREP_STOCK_HEALTH_STYLES: Record<PrepStockHealth, string> = {
  HEALTHY: "bg-status-instockBg text-status-instock",
  MONITORING: "bg-amber-100 text-amber-800",
  LOW_STOCK: "bg-status-lowBg text-status-low",
  CRITICAL: "bg-status-lowBg text-status-low",
};

export interface PreparedIngredient {
  id: string;
  name: string;
  /** The Master Data › Prep Items recipe this pool belongs to — every
   * batch of it tops up this same pool. Null only for pools that
   * predate Prep Items. */
  prepItemId: string | null;
  prepCategoryId: string | null;
  /** Level 3 costs of the Prep Item behind this pool, per base unit —
   * what a Product recipe line multiplies by. Derived, never stored. */
  costPerBaseUnit: number;
  referenceCostPerBaseUnit: number;
  prepCategoryName: string | null;
  /** The recipe's ingredient list, read live off the Prep Item — the
   * "Ingredients: X, +N More…" line on each Preparation Log card. */
  ingredients: { id: string; name: string; qty: number; unit: string }[];
  /** Synced from the most recent Prep Log's first input pack's source
   * ingredient — no longer free-typed. Null until the card has at
   * least one log against it. */
  stockCategory: string | null;
  subKategori: string | null;
  satuan: string;
  stok: number;
  /** The "low stock trigger" — editable per card. */
  lowStockThreshold: number;
  totalCostBasis: number;
  unitCost: number; // derived: totalCostBasis / stok, weighted-average
  yieldRatio: number;
  costGroup: RawIngredientCostGroup;
  /** Synced from the most recent Prep Log against this card. */
  assignedStaff: string;
  /** Synced from the most recent Prep Log's createdAt. */
  lastLoggedAt?: string | null;
  status: PrepStockHealth;
  tanggalExpired?: string | null;
  imageUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Form for creating a new PreparedIngredient inline, e.g. from the
 * Prep Log modal's "+ create new" option. Stock always starts at 0 —
 * it only grows once a Prep Log batch is logged against it. */
export interface NewPreparedIngredientForm {
  name: string;
  satuan: string;
  yieldRatio: string;
  costGroup: RawIngredientCostGroup;
  lowStockThreshold: string;
}

/** Form for editing an existing card's metadata — deliberately
 * excludes stok/totalCostBasis, which only change via a Prep Log
 * batch (the "Add Amount" flow), not direct editing. Category/
 * Sub-Category are also excluded: derived from Prep Log inputs, not
 * directly editable here. */
export interface EditPreparedIngredientForm {
  lowStockThreshold: string;
  yieldRatio: string;
  costGroup: RawIngredientCostGroup;
  imageUrl: string;
}

export interface PaginatedPreparedIngredients {
  items: PreparedIngredient[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

/** Prep Log page's own Filter panel — classification fields synced
 * from the New Prep Log modal itself (Category/Sub-Category derived
 * from the chosen ingredient, Assigned Staff from Team & Attendance). */
export interface PreparedIngredientFilterState {
  stockCategory: string;
  subKategori: string;
  assignedStaff: string;
}

export const EMPTY_PREPARED_FILTERS: PreparedIngredientFilterState = {
  stockCategory: "",
  subKategori: "",
  assignedStaff: "",
};
