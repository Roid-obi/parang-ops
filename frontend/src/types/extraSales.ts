/** One recipe line of the Product a Sub Ekstra is mapped to, scaled by
 * how many times that option was picked this period. */
export interface ExtraRowIngredient {
  key: string;
  sourceType: "RAW" | "REPACKED" | "PREPARED" | "PACKED";
  name: string;
  unit: string;
  quantityPerServing: number;
  totalQuantity: number;
  totalCost: number;
}

/** One Sub Ekstra row of a Majoo "Laporan Penjualan Sub Ekstra
 * (Rangkuman)" — e.g. Ekstra "Penyajian" › Sub Ekstra "Ice". */
export interface ExtraSalesRow {
  id: string;
  subExtraName: string;
  extraName: string;
  quantity: number;
  quantityPercent: number; // 0-1
  salesRp: number;
  salesPercent: number; // 0-1
  grossProfitRp: number;
  refundQty: number;
  refundRp: number;
  /** quantity × the mapped Product's live recipe cost; 0 when unmapped. */
  hpp: number;
  hppRefund: number;
  /** The Product whose recipe describes one serving of this option —
   * resolved live from the (Ekstra, Sub Ekstra) mapping. */
  productId: string | null;
  productName: string | null;
  mapped: boolean;
  /** True once this row's quantity has been deducted from stock. */
  stockPosted?: boolean;
  ingredients: ExtraRowIngredient[];
}

/** One ingredient's total usage across every mapped option this period. */
export interface ExtraIngredientUsage {
  key: string;
  name: string;
  unit: string;
  totalQuantity: number;
  totalCost: number;
  /** "Beans › Seasonal", ... — which options drew on it. */
  usedBy: string[];
}

export interface ExtraSalesImportSummary {
  id: string;
  periodStart: string;
  periodEnd: string;
  totalPenjualan: number;
  totalSubExtra: number;
  totalRefund: number;
  fileName: string | null;
  importedBy: string | null;
  createdAt: string;
  rowCount: number;
  /** Rows already deducted from stock (list endpoint only). */
  postedCount?: number;
}

export interface ExtraSalesImportDetail extends ExtraSalesImportSummary {
  rows: ExtraSalesRow[];
  ingredientUsage: ExtraIngredientUsage[];
}

/** What the client-side .xlsx parser produces — sent as the POST body
 * verbatim (see api/extraSales.ts's parseMajooSubExtraReport). */
export interface ParsedExtraSalesImport {
  periodStart: string;
  periodEnd: string;
  totalPenjualan: number;
  totalSubExtra: number;
  totalRefund: number;
  fileName: string;
  rows: Pick<
    ExtraSalesRow,
    | "subExtraName"
    | "extraName"
    | "quantity"
    | "quantityPercent"
    | "salesRp"
    | "salesPercent"
    | "grossProfitRp"
    | "refundQty"
    | "refundRp"
    | "hpp"
    | "hppRefund"
  >[];
}
