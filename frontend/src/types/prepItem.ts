import { CategoryStatus } from "./category";

/** One ingredient line — a Repacked Item, with the pack size that
 * counts as its quantity. Both name and qty are read live off the
 * repacked item, never copied. */
export interface PrepItemIngredient {
  id: string; // the RepackedItem's own id
  name: string;
  qty: number;
  unit: string;
  /** This line's contribution to the recipe cost (level 2 figures). */
  referenceCost: number;
  currentCost: number;
}

/**
 * Master Data › Prep Items — the RECIPE for a prep batch, not an actual
 * batch (that's Preparation Log).
 *
 * `outputQty` and `baseUnit` are server-derived: the sum of the
 * ingredients' pack sizes, in the first ingredient's unit. Neither is
 * stored or editable — the modal shows Output Qty as a read-only
 * running total.
 */
export interface PrepItem {
  id: string;
  name: string;
  status: CategoryStatus;
  prepCategoryId: string;
  prepCategoryName: string | null;
  /** The stock pool this recipe feeds — what a Product recipe line
   * actually references. Null only for a recipe whose pool hasn't been
   * created yet (pre-dates ensurePrepStock). */
  prepStockId: string | null;
  ingredients: PrepItemIngredient[];
  outputQty: number;
  baseUnit: string | null;
  /** Level 3, all derived from the ingredient lines on every read.
   * `costPerYield` is what one batch costs to make; `costPerBaseUnit`
   * divides that by the yield and is what Products multiply by. */
  referenceCost: number;
  currentCost: number;
  costPerYield: number;
  costPerBaseUnit: number;
  referenceCostPerBaseUnit: number;
  createdAt: string;
  updatedAt: string;
}

/** One row of the history table — an actual Preparation Log batch made
 * from this recipe. */
export interface PrepHistoryEntry {
  id: string;
  preparedAt: string;
  qtyProduced: number;
  unit: string;
  preparedBy: string;
  qtyRemaining: number;
}

export interface PrepItemDetail extends PrepItem {
  history: PrepHistoryEntry[];
}

export interface NewPrepItemForm {
  prepCategoryId: string;
  name: string;
  /** One entry per "Add Another Item" row. "" means an empty row the
   * user hasn't picked yet — filtered out on submit. */
  repackedItemIds: string[];
  status: CategoryStatus;
}

export const EMPTY_PREP_ITEM_FORM: NewPrepItemForm = {
  prepCategoryId: "",
  name: "",
  repackedItemIds: [""],
  status: "ACTIVE",
};

export interface PrepItemFilterState {
  status: CategoryStatus[];
  prepCategoryId: string;
  repackedItemId: string;
}

export const EMPTY_PREP_ITEM_FILTERS: PrepItemFilterState = {
  status: [],
  prepCategoryId: "",
  repackedItemId: "",
};

export interface PrepItemFilterOptions {
  categories: { id: string; name: string }[];
  repackedItems: { id: string; name: string }[];
}
