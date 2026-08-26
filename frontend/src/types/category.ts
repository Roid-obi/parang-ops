export type CategoryStatus = "ACTIVE" | "INACTIVE";

export const CATEGORY_STATUS_LABELS: Record<CategoryStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

/** Inventory Categories tab — groups Stock List items. `totalItems` is
 * always server-derived (a live COUNT of RawIngredient rows pointing
 * at this category), never something the client computes or edits. */
export interface InventoryCategory {
  id: string;
  inventoryType: string;
  name: string;
  description?: string | null;
  status: CategoryStatus;
  totalItems: number;
  createdAt: string;
  updatedAt: string;
}

/** A single Stock List item as shown inside the Inventory Category
 * Detail modal's item list — deliberately a thin slice of
 * RawIngredient (just enough to display/search), not the full model. */
export interface InventoryCategoryItem {
  id: string;
  namaBahan: string;
  satuan: string;
  stok: number;
  status: string;
}

export interface InventoryCategoryDetail extends InventoryCategory {
  items: InventoryCategoryItem[];
}

/** Product Categories tab — groups Products (Menu). No Inventory Type
 * dimension, unlike Inventory Categories. */
export interface ProductCategory {
  id: string;
  name: string;
  description?: string | null;
  status: CategoryStatus;
  totalProducts: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategoryItem {
  id: string;
  menuName: string;
  sellingPrice: number;
  segment: string;
}

export interface ProductCategoryDetail extends ProductCategory {
  products: ProductCategoryItem[];
}

/** Prep Categories tab — groups Prep Items. Same shape as Product
 * Categories (no Inventory Type dimension); `totalItems` is a live
 * server-side COUNT of PrepItem rows. */
export interface PrepCategory {
  id: string;
  name: string;
  description?: string | null;
  status: CategoryStatus;
  totalItems: number;
  createdAt: string;
  updatedAt: string;
}

export interface PrepCategoryDetail extends PrepCategory {
  /** Every Prep Item in this category — see types/prepItem.ts. Typed
   * loosely here to keep the two type files from importing each
   * other; the detail modal only reads name/outputQty/baseUnit. */
  prepItems: { id: string; name: string; outputQty: number; baseUnit: string | null }[];
}

/** Shared shape for the "Add New Category" modal — `inventoryType` is
 * only shown/required for the Inventory Categories tab (see
 * NewCategoryModal's `kind` prop); left as an empty string when
 * editing a Product Category. */
export interface NewCategoryForm {
  inventoryType: string;
  name: string;
  description: string;
  status: CategoryStatus;
}

export const EMPTY_CATEGORY_FORM: NewCategoryForm = {
  inventoryType: "",
  name: "",
  description: "",
  status: "ACTIVE",
};

export interface CategoryFilterState {
  inventoryType: string;
  status: CategoryStatus[];
}

export const EMPTY_CATEGORY_FILTERS: CategoryFilterState = {
  inventoryType: "",
  status: [],
};
