import { BarChart3 } from "lucide-react";
import { SupplierStats } from "../../types/supplier";

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function SupplierStatsCard({ stats }: { stats: SupplierStats }) {
  return (
    <div className="bg-accent-primary/5 rounded-lg border border-parang-outline/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <BarChart3 className="w-4 h-4 text-accent-primary" />
        <span className="text-xs font-bold uppercase tracking-wide text-accent-primary">
          Statistics
        </span>
      </div>

      <div className="flex items-center justify-between mb-2">
        <p className="text-sm text-parang-text">Total Linked Items</p>
        <p className="text-sm font-bold text-accent-primary">{stats.totalLinkedItems}</p>
      </div>
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-parang-divider">
        <p className="text-sm text-parang-text">Total Purchases</p>
        <p className="text-sm font-bold text-accent-primary">{stats.totalPurchases}</p>
      </div>

      <p className="text-xs text-parang-subtle">Last Purchase Date</p>
      <p className="text-sm font-semibold text-parang-text">{formatDate(stats.lastPurchaseDate)}</p>
    </div>
  );
}
