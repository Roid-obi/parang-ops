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
export interface PrepLog {
  id: string;
  preparedIngredientId: string;
  prepItemId: string | null;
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
  /** Auto-filled from the PIN-unlocked staff member; sent as
   * `assignedStaff`. */
  preppedBy: string;
  preparedAt: string;
}

export const EMPTY_PREP_LOG_FORM: NewPrepLogForm = {
  prepCategoryId: "",
  prepItemId: "",
  preppedBy: "",
  preparedAt: "",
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
