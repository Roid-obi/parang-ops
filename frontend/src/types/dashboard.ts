/** The Dashboard is scoped by one calendar month and nothing else.
 * An empty string means "whatever the server considers current" — the
 * first load, before a month is known. */
export type DashboardMonth = string;

/** "2026-06" → "June 2026". Falls back to the raw key if it isn't a
 * month at all, so a bad value shows itself instead of crashing. */
export function formatMonthLabel(month: DashboardMonth): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return new Date(Number(match[1]), Number(match[2]) - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

export interface DashboardMetric {
  value: number;
  deltaPercent: number;
}

/** One box in the Sankey. `column` is its stage in the flow:
 * 0 Suppliers → 1 Stock Purchase → 2 Product Categories → 3 HPP /
 * Gross Profit. */
export interface SankeyNode {
  id: string;
  name: string;
  column: 0 | 1 | 2 | 3;
}

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
}

export type StockTierName = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface LowStockRow {
  id: string;
  name: string;
  category: string | null;
  inventoryType: string | null;
  currentStock: number;
  minimumStock: number;
  unit: string;
  tier: StockTierName;
  /** The Stock List item's linked supplier, if it has one — what lets
   * the watchlist's "Purchase" action pre-fill New Purchase, which is
   * supplier-first. Null when the item isn't linked to any supplier. */
  supplierId: string | null;
  supplierName: string | null;
}

export interface RecentPurchaseRow {
  id: string;
  supplier: string;
  items: string[];
  total: number;
  purchasedAt: string;
}

export interface RecentSalesImportRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  /** When the file was imported — what this list is ordered by. */
  importedAt: string;
  fileName: string | null;
  /** True when this import overlaps the month currently on screen, i.e.
   * it is one of the imports the KPIs above are built from. */
  inSelectedMonth: boolean;
  revenue: number;
  matchedProducts: number;
  unmatchedProducts: number;
  /** Derived, not stored: SYNCED once every product name in the import resolves
   * to a product, PARTIAL while any still needs mapping. */
  status: "SYNCED" | "PARTIAL";
}

export interface DashboardResponse {
  filters: { month: DashboardMonth; from: string; to: string };
  /** Every month that has sales or purchase data, newest first — what
   * the month picker offers. */
  availableMonths: DashboardMonth[];
  kpi: {
    revenue: DashboardMetric;
    productSold: DashboardMetric;
    stockAlerts: { value: number; outOfStock: number };
  };
  health: {
    netMarginPercent: number;
    avgProductMarginPercent: number;
    prepYieldRatioPercent: number;
  };
  sankey: { nodes: SankeyNode[]; links: SankeyLink[] };
  masterData: {
    categories: number;
    stockItems: number;
    repacks: number;
    prepItems: number;
    products: number;
    suppliers: number;
  };
  inventorySummary: {
    /** Raw + repacked + prepared, always as of now. */
    totalValue: number;
    rawValue: number;
    repackedValue: number;
    preparedValue: number;
    itemsTracked: number;
    repackedOnHand: number;
    preparedOnHand: number;
  };
  lowStock: LowStockRow[];
  recentPurchases: RecentPurchaseRow[];
  recentSalesImports: RecentSalesImportRow[];
}
