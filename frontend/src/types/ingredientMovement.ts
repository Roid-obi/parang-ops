export type LedgerCategory =
  | "PURCHASE"
  | "SALE"
  | "WASTE"
  | "USAGE_INTERNAL"
  | "CALIBRATION"
  | "STOCK_ADJUSTMENT";

export interface MovementBreakdownItem {
  key: string;
  label: string;
  value: number;
  percent: number;
}

export interface StockAdjustmentTotal {
  up: number;
  down: number;
  net: number;
}

export interface MovementSummary {
  startDate: string;
  endDate: string;
  totalPemasukan: number;
  totalPengeluaran: number;
  net: number;
  breakdown: MovementBreakdownItem[];
  stockAdjustment: StockAdjustmentTotal;
  endingStockValue: number;
}

export interface LedgerRow {
  id: string;
  date: string;
  type: LedgerCategory;
  itemName: string;
  quantity?: number;
  unit?: string;
  amount: number;
  note?: string;
  recordedBy?: string;
}

export interface LedgerResponse {
  rows: LedgerRow[];
  total: number;
  page: number;
  pageSize: number;
}
