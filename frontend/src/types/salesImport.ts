export interface SalesImportRow {
  id: string;
  /** Product Master's name when the SKU matched, otherwise whatever
   * Majoo sent. Never stored resolved — see resolveProductsForRows. */
  productName: string;
  /** The name exactly as it arrived in the file, kept so an unmatched
   * row is still recognisable while being mapped. */
  importedProductName: string;
  /** The linking key. Matching is by SKU only — never by name. */
  sku: string;
  /** Product Master id once the SKU resolves, else null. */
  productId: string | null;
  /** Category read live off the linked product; null when unmatched.
   * Sales Log never links to a Product Category directly — it only
   * ever reads one through the product. */
  productCategory: string | null;
  /** False = this SKU isn't in Product Master. The row shows an
   * Unmatched SKU badge and can be mapped by hand. */
  skuMatched: boolean;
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
   * skuMatched, since the SKU match is the only way a row gets one. */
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
}

export interface SalesImportDetail extends SalesImportSummary {
  rows: SalesImportRow[];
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
    | "skuMatched"
    | "importedProductName"
    | "hppMatched"
  >[];
}
