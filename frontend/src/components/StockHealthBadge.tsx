import { StockHealth } from "../types/purchase";

const CONFIG: Record<StockHealth, { label: string; className: string }> = {
  HEALTHY: { label: "HEALTHY", className: "bg-status-instockBg text-status-instock" },
  MONITORING: { label: "MONITORING", className: "bg-info-container text-parang-neutral" },
  LOW_STOCK: { label: "LOW STOCK", className: "bg-status-lowBg text-status-low" },
  CRITICAL: { label: "CRITICAL", className: "bg-status-lowBg text-status-error" },
};

/**
 * The ONE badge component every module renders — Stock List, Stock
 * Purchase, Repacked Stock, Preparation Log, Stock Status Overview.
 * No module defines its own status variant (spec §3.2).
 */
export default function StockHealthBadge({ status }: { status: StockHealth }) {
  const { label, className } = CONFIG[status];
  return (
    <span className={`text-[10px] font-bold font-mono tracking-wide px-2.5 py-1 rounded-full ${className}`}>
      {label}
    </span>
  );
}
