import { USAGE_HISTORY_KIND_LABELS, UsageHistoryEntry } from "../types/rawIngredientStock";

const KIND_BADGE_STYLES: Record<UsageHistoryEntry["kind"], string> = {
  PREP_LOG_CONSUMPTION: "bg-info-container text-parang-text",
  REPACK_CONSUMPTION: "bg-purple-100 text-purple-700",
  SALE_CONSUMPTION: "bg-blue-50 text-blue-700",
  PURCHASE: "bg-status-instockBg text-status-instock",
  ADJUSTMENT: "bg-amber-100 text-amber-800",
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * The shared Usage History timeline — one signed movement per row,
 * negative for anything consumed, positive for anything added. Used by
 * the Stock List item, Repacked Stock and Prep Stock detail modals; all
 * three feed it the same UsageHistoryEntry shape from their own
 * `/usage-history` endpoint, differing only in the unit each row is
 * denominated in.
 */
export default function UsageHistoryPanel({
  entries,
  unit,
  loading = false,
  showCost = true,
  emptyMessage = "No recorded movements yet.",
}: {
  entries: UsageHistoryEntry[];
  unit: string;
  loading?: boolean;
  /** Prep/repack timelines have no meaningful per-row Rp for every
   * kind — pass false to show quantity only. */
  showCost?: boolean;
  emptyMessage?: string;
}) {
  if (loading) return <p className="text-sm text-parang-subtle">Loading history...</p>;
  if (entries.length === 0) return <p className="text-sm text-parang-subtle">{emptyMessage}</p>;

  return (
    <div className="border border-parang-divider rounded-lg overflow-hidden">
      {entries.map((entry, idx) => (
        <div
          key={idx}
          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
            idx % 2 === 1 ? "bg-gray-50/60" : ""
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-0.5">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                  KIND_BADGE_STYLES[entry.kind]
                }`}
              >
                {USAGE_HISTORY_KIND_LABELS[entry.kind]}
              </span>
              <span className="text-parang-subtle text-xs font-mono whitespace-nowrap">
                {formatDateTime(entry.date)}
              </span>
            </div>
            <p className="text-parang-text truncate">{entry.label}</p>
            {entry.recordedBy && <p className="text-xs text-parang-subtle">by {entry.recordedBy}</p>}
          </div>
          <div className="text-right shrink-0">
            <p
              className={`font-mono font-semibold ${
                entry.quantity >= 0 ? "text-status-instock" : "text-status-low"
              }`}
            >
              {entry.quantity >= 0 ? "+" : ""}
              {Number(entry.quantity.toFixed(2))} {unit}
            </p>
            {showCost && entry.cost !== 0 && (
              <p className="text-xs text-parang-subtle font-mono">
                {entry.cost >= 0 ? "+" : ""}Rp {Math.abs(entry.cost).toLocaleString("id-ID")}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
