import { MoreVertical } from "lucide-react";
import { InventoryItemSummary } from "../../types/purchase";
import StockHealthBadge from "../StockHealthBadge";

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function formatRupiah(value: number | null) {
  if (value === null) return "—";
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

export default function PurchaseItemCard({ item }: { item: InventoryItemSummary }) {
  return (
    <div className="bg-white rounded-xl border border-parang-outline/30 shadow-sm p-5 flex flex-col">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-bold text-parang-text">{item.name}</h3>
          <p className="text-sm text-parang-subtle">
            {item.category}
            {item.subCategory ? ` / ${item.subCategory}` : ""}
          </p>
        </div>
        <StockHealthBadge status={item.status} />
      </div>

      <div className="flex items-center justify-between text-xs mb-3 pb-3 border-b border-parang-divider">
        <div>
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">Stock Qty</p>
          <p className="font-semibold font-mono text-parang-text">
            {item.currentStock} {item.purchaseUnit}
          </p>
        </div>
        <div className="text-right">
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">Last Update</p>
          <p className="font-medium text-parang-neutral font-mono">{formatDate(item.updatedAt)}</p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm text-parang-neutral">
          Purchase Price: {formatRupiah(item.weightedAverageUnitCost)}
        </span>
        <button type="button" className="text-parang-subtle hover:text-parang-text" aria-label="More actions">
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
