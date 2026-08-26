import { RawIngredient } from "./ingredient";

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  rawIngredientId: string;
  rawIngredient?: RawIngredient;
  quantity: number;
  pricePerUnit: number;
}

export interface Purchase {
  id: string;
  supplier: string;
  purchasedBy: string;
  purchasedAt: string;
  totalPrice: number;
  createdAt: string;
  items: PurchaseItem[];
}

/** One row in the "New Purchase" modal — references an existing
 * ingredient by id. */
export interface NewPurchaseLineForm {
  rawIngredientId: string;
  quantity: string;
  pricePerUnit: string;
}

export interface NewPurchaseForm {
  supplier: string;
  purchasedBy: string;
  purchasedAt: string;
  items: NewPurchaseLineForm[];
}

/** Filter dimensions for the Stock Purchase page's own Filter panel —
 * distinct from Stock List's FilterState since the spec calls out a
 * different set: Supplier, Item, Category ("Type" per Stock List's own
 * vocabulary — see stockCategory), Type ("Category" per Stock List's
 * vocabulary — see subKategori), stock status, and purchase month.
 * Named to match the underlying RawIngredient fields, with the UI
 * labels handled at render time. */
export interface PurchaseFilterState {
  supplier: string;
  itemName: string;
  stockCategory: string;
  subKategori: string;
  stockTier: "" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  /** "YYYY-MM" from a <input type="month">, converted to a
   * tanggalBeliFrom/To range when building the request. */
  month: string;
}

export const EMPTY_PURCHASE_FILTERS: PurchaseFilterState = {
  supplier: "",
  itemName: "",
  stockCategory: "",
  subKategori: "",
  stockTier: "",
  month: "",
};
