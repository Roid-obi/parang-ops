import { CategoryStatus } from "./category";

export type PrepIngredientSourceType = "REPACKED" | "RAW" | "PREP";

/** One ingredient line — a Repacked Item, Stock List item, or Prep Item. */
export interface PrepItemIngredient {
  id: string; // the line id
  sourceType: PrepIngredientSourceType;
  repackedItemId: string | null;
  rawIngredientId: string | null;
  sourcePrepItemId?: string | null;
  name: string;
  qty: number; // total quantity in recipe (in unit)
  packCount?: number;
  packSize?: number;
  unit: string;
  /** This line's contribution to the recipe cost (level 2, 1, or 3 figures). */
  referenceCost: number;
  currentCost: number;
}

/**
 * Master Data › Prep Items — the RECIPE for a prep batch, not an actual
 * batch (that's Preparation Log).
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

export interface NewPrepItemIngredientRow {
  rowId: string;
  sourceType: PrepIngredientSourceType;
  itemId: string; // repackedItemId or rawIngredientId
  quantity: string;
  inputUnit?: string;
}

let rowCounter = 0;
export function nextPrepItemRowId() {
  rowCounter += 1;
  return `prep-row-${rowCounter}`;
}

export function emptyPrepIngredientRow(
  sourceType: PrepIngredientSourceType = "REPACKED"
): NewPrepItemIngredientRow {
  return {
    rowId: nextPrepItemRowId(),
    sourceType,
    itemId: "",
    quantity: "1",
  };
}

export interface NewPrepItemForm {
  prepCategoryId: string;
  name: string;
  ingredients: NewPrepItemIngredientRow[];
  status: CategoryStatus;
  outputQty: string;
  outputUnit: string;
}

export const EMPTY_PREP_ITEM_FORM: NewPrepItemForm = {
  prepCategoryId: "",
  name: "",
  ingredients: [emptyPrepIngredientRow("REPACKED")],
  status: "ACTIVE",
  outputQty: "1",
  outputUnit: "ml",
};

export interface PrepItemFilterState {
  status: CategoryStatus[];
  prepCategoryId?: string;
  repackedItemId?: string;
  rawIngredientId?: string;
  sourcePrepItemId?: string;
}

export const EMPTY_PREP_ITEM_FILTERS: PrepItemFilterState = {
  status: [],
  prepCategoryId: "",
  repackedItemId: "",
  rawIngredientId: "",
};

export interface PrepItemFilterOptions {
  categories: { id: string; name: string }[];
  repackedItems: { id: string; name: string }[];
  rawIngredients?: { id: string; namaBahan: string }[];
}
