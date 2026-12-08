export type PrepLogStatus = "DRAFT" | "TERVERIFIKASI";

export interface PrepLogIngredientRow {
  id: string;
  packedStockId: string;
  packName: string;
  namaBahan: string; // the pack's source raw ingredient's name
  quantity: number; // packs consumed
  weightPerPack: number;
  weightUnit: string;
  costAtUse: number;
}

/**
 * One production batch of a Master Data › Prep Items recipe.
 *
 * Everything except who logged it and when is DERIVED from that recipe
 * — which packs were consumed, how much output it yielded, in what
 * unit — so there's nothing here the modal asks for twice.
 */
/**
 * A manually-defined batch within one month (Preparation Log's
 * "Batch Classification" bar). Numbering restarts at 1 each month;
 * the date range is free-form and may overlap other batches.
 */
export interface PrepBatch {
  id: string;
  year: number;
  /** 1–12 */
  month: number;
  batchNumber: number;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  notes: string | null;
  createdBy: string | null;
  logCount: number;
  /** Prep stock pools with at least one log filed under this batch. */
  preparedIngredientIds: string[];
}

export type PrepBatchRef = Pick<
  PrepBatch,
  "id" | "year" | "month" | "batchNumber" | "startDate" | "endDate"
>;

export interface PrepBatchForm {
  startDate: string;
  endDate: string;
  notes: string;
}

export interface PrepLog {
  id: string;
  preparedIngredientId: string;
  prepItemId: string | null;
  prepBatchId: string | null;
  prepBatch: PrepBatchRef | null;
  prepItemName: string;
  prepCategoryId: string | null;
  prepCategoryName: string | null;
  outputName: string;
  outputUnit: string;
  totalOutputQuantity: number;
  assignedStaff: string;
  status: PrepLogStatus;
  ingredients: PrepLogIngredientRow[];
  createdAt: string;
  updatedAt: string;
}

/** The "Add Prep Logs" modal's form. Prep Category only narrows the
 * Source Prep Items dropdown — it isn't posted; the chosen prep item
 * already carries its own category. */
export interface NewPrepLogForm {
  prepCategoryId: string;
  prepItemId: string;
  /** The batch this log is filed under — required. */
  prepBatchId: string;
  /** Auto-filled from the PIN-unlocked staff member; sent as
   * `assignedStaff`. */
  preppedBy: string;
  preparedAt: string;
  /** How many pcs of the recipe were prepared (whole number ≥ 1).
   * Kept as a string so the input can be cleared while typing. */
  quantity: string;
}

export const EMPTY_PREP_LOG_FORM: NewPrepLogForm = {
  prepCategoryId: "",
  prepItemId: "",
  prepBatchId: "",
  preppedBy: "",
  preparedAt: "",
  quantity: "1",
};

export interface PrepLogFilterState {
  prepCategoryId: string;
  prepItemId: string;
  /** "" = any, "IN" = stock on hand, "OUT" = depleted. */
  stockState: "" | "IN" | "OUT";
}

export const EMPTY_PREP_LOG_FILTERS: PrepLogFilterState = {
  prepCategoryId: "",
  prepItemId: "",
  stockState: "",
};

export interface PaginatedPrepLogs {
  items: PrepLog[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
