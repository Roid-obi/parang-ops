export type PurchasePaymentMethod = "CASH" | "TRANSFER" | "CREDIT";

export const PAYMENT_METHOD_LABELS: Record<PurchasePaymentMethod, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer",
  CREDIT: "Utang",
};

export interface PurchaseItem {
  id: string;
  rawIngredientId: string;
  name: string;
  /** Base unit that `quantity` is measured in. */
  unit: string;
  quantity: number;
  /** Rp paid for this line. */
  lineTotal: number;
}

export interface Purchase {
  id: string;
  supplierId: string | null;
  supplier: string;
  purchasedBy: string;
  purchasedAt: string;
  totalPrice: number;
  invoiceNo: string | null;
  /** Null on purchases recorded before payment was tracked. */
  paymentMethod: PurchasePaymentMethod | null;
  isPaid: boolean | null;
  paidAt: string | null;
  hasReceipt: boolean;
  createdAt: string;
  items: PurchaseItem[];
}

export interface PurchaseDetail extends Purchase {
  /** Image data URL. */
  receiptPhoto: string | null;
}

/** "incomplete" = no invoice number, or payment never recorded. */
export type PurchaseStatusFilter = "" | "unpaid" | "incomplete";

export interface PurchaseListResponse {
  items: Purchase[];
  /** Covers every matching purchase, not just this page. */
  summary: {
    totalPrice: number;
    unpaidCount: number;
    unpaidTotal: number;
    /** Purchases whose payment status was never recorded. */
    unrecordedCount: number;
  };
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface PurchaseDetailsPatch {
  invoiceNo?: string;
  paymentMethod?: PurchasePaymentMethod;
  isPaid?: boolean;
  /** Null removes the photo. */
  receiptPhoto?: string | null;
}

/** One row in the "New Purchase" modal — references an existing
 * ingredient by id. */
export interface NewPurchaseLineForm {
  rawIngredientId: string;
  quantity: string;
  pricePerUnit: string;
}

export interface NewPurchaseForm {
  supplierId: string;
  purchasedBy: string;
  purchasedAt: string;
  invoiceNo: string;
  paymentMethod: PurchasePaymentMethod | "";
  /** Image data URL, or "". */
  receiptPhoto: string;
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
