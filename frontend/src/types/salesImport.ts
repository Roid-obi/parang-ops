export interface SalesImportRow {
  id: string;
  /** Product Master's name when the name matched, otherwise whatever
   * Majoo sent. Never stored resolved — see resolveProductsForRows. */
  productName: string;
  /** The name exactly as it arrived in the file — this is the linking
   * key: rows match a product by name (case/spacing ignored). */
  importedProductName: string;
  /** Majoo's SKU, kept only as an import snapshot — not used for
   * matching anymore. */
  sku: string;
  /** Product Master id once the name resolves, else null. */
  productId: string | null;
  /** Category read live off the linked product; null when unmatched.
   * Sales Log never links to a Product Category directly — it only
   * ever reads one through the product. */
  productCategory: string | null;
  /** False = no product in Product Master has this name. The row
   * shows an Unmatched badge and can be linked by hand. */
  productMatched: boolean;
  /** True once this row's quantity has been deducted from stock (posted
   * as a SALE). Set by the detail endpoint only. */
  stockPosted?: boolean;
  outlet: string | null;
  department: string | null;
  category: string | null;
  productType: string | null;
  quantitySold: number;
  quantitySoldPercent: number; // 0-1
  salesRp: number;
  salesPercent: number; // 0-1
  hpp: number;
  /** Whether hpp was resolved from a matching Product — mirrors
   * productMatched, since the name match is the only way a row gets one. */
  hppMatched: boolean;
  refundQty: number;
  refundRp: number;
  hppRefund: number;
  grossProfitRp: number;
}

export interface SalesImportSummary {
  id: string;
  periodStart: string;
  periodEnd: string;
  totalPenjualan: number;
  totalLabaKotor: number;
  totalProdukTerjual: number;
  fileName: string | null;
  importedBy: string | null;
  createdAt: string;
  rowCount: number;
  /** Rows already deducted from stock (list endpoint only). */
  postedCount?: number;
}

export interface SalesImportDetail extends SalesImportSummary {
  rows: SalesImportRow[];
  /** Ingredient cost of the options in a Runchise import; not in any row. */
  optionsHpp: number;
}

/** What the client-side .xlsx parser produces — sent as the POST
 * body verbatim (see api/salesImports.ts's parseMajooSalesReport). */
export interface ParsedSalesImport {
  periodStart: string;
  periodEnd: string;
  totalPenjualan: number;
  totalLabaKotor: number;
  totalProdukTerjual: number;
  fileName: string;
  /** The parser only produces what the file itself contains — every
   * resolved field above is added by the server on read. */
  rows: Omit<
    SalesImportRow,
    | "id"
    | "productId"
    | "productCategory"
    | "productMatched"
    | "importedProductName"
    | "hppMatched"
  >[];
}
