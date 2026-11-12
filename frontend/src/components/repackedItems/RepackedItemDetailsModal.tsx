import { useEffect, useMemo, useState } from "react";
import { X, Pencil, Search } from "lucide-react";
import { RepackedItemDetail } from "../../types/repackedItem";
import { fetchRepackedItemById } from "../../api/repackedItems";
import RepackedItemStatusBadge from "./RepackedItemStatusBadge";

/** How many history rows show before "View All Repacking History". */
const HISTORY_PREVIEW = 5;

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface RepackedItemDetailsModalProps {
  repackedItemId: string;
  onClose: () => void;
  onEdit: () => void;
  /** Jumps to Stock List — the source item's own master record. */
  onViewSourceItem?: () => void;
}

/**
 * The row-click detail view for Master Data › Repacked Items: the
 * definition's own fields on top, and underneath it every actual
 * repacking run recorded from Inventory › Repacked Stock.
 *
 * That history is entirely derived — nothing here writes it. Recording
 * a run on Repacked Stock is what appends a row, which is exactly why
 * "Quantity Produced" reads the run's frozen `qtyProduced` rather than
 * its live `stok`: packs get consumed by recipes and prep logs
 * afterwards, but what was produced that day never changes.
 */
export default function RepackedItemDetailsModal({
  repackedItemId,
  onClose,
  onEdit,
  onViewSourceItem,
}: RepackedItemDetailsModalProps) {
  const [item, setItem] = useState<RepackedItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    fetchRepackedItemById(repackedItemId)
      .then(setItem)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load repacked item.")
      );
  }, [repackedItemId]);

  const filteredHistory = useMemo(() => {
    if (!item) return [];
    const q = historySearch.trim().toLowerCase();
    if (!q) return item.history;
    return item.history.filter(
      (h) =>
        h.packedBy.toLowerCase().includes(q) ||
        formatDateTime(h.packedAt).toLowerCase().includes(q) ||
        String(h.qtyProduced).includes(q)
    );
  }, [item, historySearch]);

  const visibleHistory = showAllHistory
    ? filteredHistory
    : filteredHistory.slice(0, HISTORY_PREVIEW);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Repacked Item Details</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-5">
          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          {!item && !error && <p className="text-sm text-parang-subtle">Loading...</p>}

          {item && (
            <>
              {/* Basic info */}
              <div className="rounded-lg border border-parang-outline/40 px-4 sm:px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-5">
                <Detail label="Repacked Item Name" value={item.name} strong />
                <div>
                  <FieldLabel>Status</FieldLabel>
                  <RepackedItemStatusBadge status={item.status} />
                </div>
                <div>
                  <FieldLabel>{item.isBlend ? "Source Stock Items" : "Source Stock Item"}</FieldLabel>
                  <ul className="space-y-0.5">
                    {item.ingredients.map((line) => {
                      // Only the main source links out — it's the one
                      // onViewSourceItem opens.
                      const isPrimary = line.rawIngredientId === item.sourceIngredientId;
                      return (
                        <li key={line.rawIngredientId} className="text-sm">
                          {isPrimary && onViewSourceItem ? (
                            <button
                              type="button"
                              onClick={onViewSourceItem}
                              className="font-medium text-accent-primary hover:underline text-left"
                            >
                              {line.name}
                            </button>
                          ) : (
                            <span className="font-medium text-parang-text">{line.name}</span>
                          )}
                          {item.isBlend && (
                            <span className="ml-1 font-mono text-xs text-parang-subtle">
                              {line.quantity} {line.unit}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <Detail label="Inventory Type" value={item.inventoryType || "—"} />
                <Detail label="Inventory Category" value={item.category || "—"} />
                <Detail label="Pack Size" value={`${item.packSize} ${item.baseUnit}`} mono />

                <Detail label="Pack Unit" value={item.packUnit} />
                <Detail
                  label="Source Stock Available"
                  value={item.ingredients
                    .map((line) =>
                      item.isBlend
                        ? `${line.name}: ${line.stok} ${line.unit}`
                        : `${line.stok} ${line.unit}`
                    )
                    .join(" · ")}
                  mono
                  hint={
                    item.maxPacksAvailable > 0
                      ? `Enough for ${item.maxPacksAvailable} more pack(s).`
                      : "Not enough on hand for another pack — buy more on Stock Purchase."
                  }
                />
              </div>

              {/* Repacking history */}
              <div className="rounded-lg border border-parang-outline/40 overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4">
                  <h3 className="text-base font-semibold text-parang-text">Repacking History</h3>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline bg-white w-56">
                    <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search..."
                      className="w-full text-sm outline-none bg-transparent"
                    />
                  </div>
                </div>

                {item.history.length === 0 ? (
                  <p className="px-4 sm:px-6 pb-5 text-sm text-parang-subtle">
                    No repacking runs yet — record one from Inventory › Repacked Stock and it'll
                    show up here.
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                      <thead>
                        <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                          <th className="px-4 sm:px-6 py-3 font-semibold">Date</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Quantity Produced</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Repacked by</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleHistory.map((run) => (
                          <tr key={run.id} className="border-t border-parang-divider">
                            <td className="px-4 sm:px-6 py-3.5 text-parang-text whitespace-nowrap">
                              {formatDateTime(run.packedAt)}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 font-semibold text-parang-text whitespace-nowrap">
                              {run.qtyProduced} Pack{run.qtyProduced === 1 ? "" : "s"}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 text-parang-text whitespace-nowrap">
                              {run.packedBy}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 font-mono text-parang-subtle whitespace-nowrap">
                              {run.qtyRemaining} left
                            </td>
                          </tr>
                        ))}
                        {visibleHistory.length === 0 && (
                          <tr className="border-t border-parang-divider">
                            <td colSpan={4} className="px-4 sm:px-6 py-4 text-sm text-parang-subtle">
                              No runs match "{historySearch}".
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    </div>

                    {filteredHistory.length > HISTORY_PREVIEW && (
                      <button
                        type="button"
                        onClick={() => setShowAllHistory((v) => !v)}
                        className="w-full py-3.5 bg-gray-50 border-t border-parang-divider text-sm font-semibold text-accent-primary hover:bg-gray-100"
                      >
                        {showAllHistory
                          ? "Show Less"
                          : `View All Repacking History (${filteredHistory.length}) →`}
                      </button>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-lg">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onEdit}
            disabled={!item}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            <Pencil className="w-4 h-4" />
            Edit Repacked Item
          </button>
        </div>
      </div>
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-parang-subtle mb-1.5 font-medium">{children}</p>;
}

function Detail({
  label,
  value,
  mono = false,
  strong = false,
  hint,
}: {
  label: string;
  value: string;
  mono?: boolean;
  strong?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <p
        className={`text-sm text-parang-text ${mono ? "font-mono" : ""} ${
          strong ? "font-bold" : "font-medium"
        }`}
      >
        {value}
      </p>
      {hint && <p className="text-[11px] text-parang-subtle mt-0.5">{hint}</p>}
    </div>
  );
}
