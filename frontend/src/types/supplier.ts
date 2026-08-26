import { CategoryStatus } from "./category";

export type SupplierStatus = CategoryStatus; // ACTIVE | INACTIVE — same enum, reused rather than duplicated

/** One row in the Suppliers table. `totalItems` is always server-
 * derived (a live COUNT of SupplierInventory rows), never something
 * the client computes or edits — same convention as Category List's
 * totalItems/totalProducts. */
export interface Supplier {
  id: string;
  supplierName: string;
  contactPerson?: string | null;
  phone?: string | null;
  notes?: string | null;
  status: SupplierStatus;
  totalItems: number;
  createdAt: string;
  updatedAt: string;
}

/** A single linked Stock List item, as shown in the New/Edit Supplier
 * modal's "Linked Inventory Items" table and the Supplier Details
 * modal's "Linked Stock List" table. Inventory Type/Category/unit are
 * always read live off the linked RawIngredient — never duplicated
 * onto the link itself (per the spec's own "Do NOT duplicate
 * inventory data"). */
export interface SupplierLinkedItem {
  id: string; // the RawIngredient's own id
  namaBahan: string;
  satuan: string;
  inventoryType: string | null;
  category: string | null;
}

export interface SupplierStats {
  totalLinkedItems: number;
  totalPurchases: number;
  lastPurchaseDate: string | null;
}

export interface SupplierDetail extends Supplier {
  stats: SupplierStats;
  items: SupplierLinkedItem[];
}

/** Add/Edit Supplier modal's own form shape. `stockItemIds` is built
 * up via the Select Stock Items modal — there is deliberately no way
 * to type a new item by hand (see SelectStockItemsModal's own
 * comment). */
export interface NewSupplierForm {
  supplierName: string;
  contactPerson: string;
  phone: string;
  notes: string;
  status: SupplierStatus;
  stockItemIds: string[];
  // Kept alongside stockItemIds so the "Linked Inventory Items" table
  // can render Inventory Type/Category/Item Name without a second
  // fetch — populated whenever an item is added via Select Stock
  // Items, or when opening the modal to edit an existing supplier.
  stockItemDetails: SupplierLinkedItem[];
}

export const EMPTY_SUPPLIER_FORM: NewSupplierForm = {
  supplierName: "",
  contactPerson: "",
  phone: "",
  notes: "",
  status: "ACTIVE",
  stockItemIds: [],
  stockItemDetails: [],
};

export interface SupplierFilterState {
  status: SupplierStatus[];
  contactPerson: string;
  inventoryType: string;
  category: string;
}

export const EMPTY_SUPPLIER_FILTERS: SupplierFilterState = {
  status: [],
  contactPerson: "",
  inventoryType: "",
  category: "",
};

export interface SupplierFilterOptions {
  contactPersons: string[];
  inventoryTypes: string[];
  categories: string[];
}
