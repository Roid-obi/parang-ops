export type StockEventType = "PURCHASE" | "ADJUSTMENT";

export interface RecordAdjustmentForm {
  quantityDelta: string; // signed — can be typed as negative
  recordedBy: string;
  note: string;
}

/** One row in the merged Usage History panel — consumption via a Prep
 * Log batch, consumption via repacking into Repacked Stock,
 * consumption via a sale/waste/etc transaction, or an inbound
 * purchase/correction event. `quantity` and `cost` are both signed:
 * negative for anything consumed, positive for anything added. */
export interface UsageHistoryEntry {
  kind:
    | "PREP_LOG_CONSUMPTION"
    | "REPACK_CONSUMPTION"
    | "SALE_CONSUMPTION"
    | "PURCHASE"
    | "ADJUSTMENT";
  date: string;
  quantity: number;
  cost: number;
  label: string;
  recordedBy: string | null;
}

export const USAGE_HISTORY_KIND_LABELS: Record<UsageHistoryEntry["kind"], string> = {
  PREP_LOG_CONSUMPTION: "Prep Log",
  REPACK_CONSUMPTION: "Repacked",
  SALE_CONSUMPTION: "Transaction",
  PURCHASE: "Purchase",
  ADJUSTMENT: "Adjustment",
};
