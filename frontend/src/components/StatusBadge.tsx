import { StockStatus } from "../types/ingredient";

const CONFIG: Record<StockStatus, { label: string; className: string }> = {
  IN_STOCK: {
    label: "IN STOCK",
    className: "bg-status-instockBg text-status-instock",
  },
  LOW_STOCK: {
    label: "LOW STOCK",
    className: "bg-status-lowBg text-status-low",
  },
  EXPIRED: {
    label: "EXPIRED",
    className: "bg-status-lowBg text-status-low",
  },
};

export default function StatusBadge({ status }: { status: StockStatus }) {
  const { label, className } = CONFIG[status];
  return (
    <span
      className={`text-[10px] font-bold font-mono tracking-wide px-2.5 py-1 rounded-full ${className}`}
    >
      {label}
    </span>
  );
}

/** The simpler two-tier badge used on Stock Purchase and Repacked
 * Stock cards ("IN STOCK" / "OUT OF STOCK") — those pages don't show
 * the LOW_STOCK/EXPIRED distinction, just whether there's any on hand. */
export function InStockBadge({ inStock }: { inStock: boolean }) {
  return (
    <span
      className={`text-[10px] font-bold font-mono tracking-wide px-2.5 py-1 rounded-full ${
        inStock
          ? "bg-status-instockBg text-status-instock"
          : "bg-status-lowBg text-status-low"
      }`}
    >
      {inStock ? "IN STOCK" : "OUT OF STOCK"}
    </span>
  );
}
