import { useEffect, useMemo, useState } from "react";
import { X, Pencil, Search } from "lucide-react";
import { PrepItemDetail } from "../../types/prepItem";
import { fetchPrepItemById } from "../../api/prep";
import RepackedItemStatusBadge from "../repackedItems/RepackedItemStatusBadge";
import { formatUnitCost } from "../../utils/formatCost";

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

interface PrepItemDetailsModalProps {
  prepItemId: string;
  onClose: () => void;
  onEdit: () => void;
}

/**
 * Row-click detail view for a Prep Item: the recipe's own fields and
 * its ingredient list, plus every Preparation Log batch made from it.
 *
 * The history is entirely derived — nothing here writes it. A batch
 * appears once it's logged on Inventory › Preparation Log against this
 * recipe.
 */
export default function PrepItemDetailsModal({
  prepItemId,
  onClose,
  onEdit,
}: PrepItemDetailsModalProps) {
  const [item, setItem] = useState<PrepItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    fetchPrepItemById(prepItemId)
      .then(setItem)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load prep item."));
  }, [prepItemId]);

  const filteredHistory = useMemo(() => {
    if (!item) return [];
    const q = historySearch.trim().toLowerCase();
    if (!q) return item.history;
    return item.history.filter(
      (h) =>
        h.preparedBy.toLowerCase().includes(q) ||
        formatDateTime(h.preparedAt).toLowerCase().includes(q) ||
        String(h.qtyProduced).includes(q)
    );
  }, [item, historySearch]);

  const visible = showAll ? filteredHistory : filteredHistory.slice(0, HISTORY_PREVIEW);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Prep Item Details</h2>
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
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Basic info */}
                <div className="rounded-lg border border-parang-outline/40 px-4 sm:px-6 py-5 grid grid-cols-2 gap-x-6 gap-y-5">
                  <Detail label="Prep Item Name" value={item.name} strong />
                  <div>
                    <FieldLabel>Status</FieldLabel>
                    <RepackedItemStatusBadge status={item.status} />
                  </div>
                  <Detail label="Base Unit" value={item.baseUnit || "—"} />
                  <Detail label="Prep Category" value={item.prepCategoryName || "—"} />
                </div>

                {/* Ingredients */}
                <div className="rounded-lg border border-parang-outline/40 px-4 sm:px-6 py-5">
                  <div className="flex items-center justify-between mb-3">
                    <FieldLabel>Source Ingredients</FieldLabel>
                    <FieldLabel>Qty</FieldLabel>
                  </div>
                  {item.ingredients.map((ing) => (
                    <div key={ing.id} className="flex items-center justify-between gap-4 py-1.5 border-b border-gray-100 last:border-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0 ${
                            ing.sourceType === "RAW"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : ing.sourceType === "PREP"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : "bg-parang-highlight text-accent-primary border border-parang-outline/40"
                          }`}
                        >
                          {ing.sourceType === "RAW"
                            ? "Stock List"
                            : ing.sourceType === "PREP"
                            ? "Prep Item"
                            : "Repacked"}
                        </span>
                        <span className="text-sm font-medium text-parang-text truncate">{ing.name}</span>
                      </div>
                      <span className="text-right whitespace-nowrap shrink-0">
                        <span className="block text-sm font-semibold text-accent-primary">
                          {ing.qty} {ing.unit}
                        </span>
                        <span className="block text-[11px] font-mono text-parang-subtle">
                          Rp {formatUnitCost(ing.currentCost || ing.referenceCost)}
                        </span>
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-4 mt-3 pt-3 border-t border-parang-divider">
                    <span className="text-sm font-semibold text-parang-text">Output Qty</span>
                    <span className="text-sm font-bold font-mono text-parang-text whitespace-nowrap">
                      {item.outputQty} {item.baseUnit || ""}
                    </span>
                  </div>

                  {/* Level 3 of the cost hierarchy — every figure derived
                      from the lines above, nothing stored or entered. */}
                  <div className="mt-4 pt-3 border-t border-parang-divider space-y-1.5">
                    <CostRow label="Reference Cost" value={`Rp ${formatUnitCost(item.referenceCost)}`} />
                    <CostRow
                      label="Current Cost"
                      value={item.currentCost ? `Rp ${formatUnitCost(item.currentCost)}` : "—"}
                    />
                    <CostRow
                      label="Cost per Yield"
                      value={item.costPerYield ? `Rp ${formatUnitCost(item.costPerYield)}` : "—"}
                      hint={`per batch of ${item.outputQty} ${item.baseUnit ?? ""}`}
                    />
                    <CostRow
                      label="Cost per Base Unit"
                      value={
                        item.costPerBaseUnit
                          ? `Rp ${formatUnitCost(item.costPerBaseUnit)} / ${item.baseUnit ?? ""}`
                          : "—"
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Prep history */}
              <div className="rounded-lg border border-parang-outline/40 overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4">
                  <h3 className="text-base font-semibold text-parang-text">Prep History</h3>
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
                    No prep batches yet — log one from Inventory › Preparation Log and it'll show up
                    here.
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                      <thead>
                        <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                          <th className="px-4 sm:px-6 py-3 font-semibold">Date</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Quantity Produced</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Prep by</th>
                          <th className="px-4 sm:px-6 py-3 font-semibold">Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((run) => (
                          <tr key={run.id} className="border-t border-parang-divider">
                            <td className="px-4 sm:px-6 py-3.5 text-parang-text whitespace-nowrap">
                              {formatDateTime(run.preparedAt)}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 font-semibold text-parang-text whitespace-nowrap">
                              {run.qtyProduced} {run.unit}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 text-parang-text whitespace-nowrap">
                              {run.preparedBy || "—"}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 font-mono text-parang-subtle whitespace-nowrap">
                              {run.qtyRemaining} left
                            </td>
                          </tr>
                        ))}
                        {visible.length === 0 && (
                          <tr className="border-t border-parang-divider">
                            <td colSpan={4} className="px-4 sm:px-6 py-4 text-sm text-parang-subtle">
                              No batches match "{historySearch}".
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    </div>

                    {filteredHistory.length > HISTORY_PREVIEW && (
                      <button
                        type="button"
                        onClick={() => setShowAll((v) => !v)}
                        className="w-full py-3.5 bg-gray-50 border-t border-parang-divider text-sm font-semibold text-accent-primary hover:bg-gray-100"
                      >
                        {showAll ? "Show Less" : `View All Prep History (${filteredHistory.length}) →`}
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
            Edit Prep Item
          </button>
        </div>
      </div>
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-parang-subtle mb-1.5 font-medium">{children}</p>;
}

function Detail({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <p className={`text-sm text-parang-text ${strong ? "font-bold" : "font-medium"}`}>{value}</p>
    </div>
  );
}

function CostRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-sm text-parang-subtle">
        {label}
        {hint && <span className="block text-[11px] text-parang-subtle/80">{hint}</span>}
      </span>
      <span className="text-sm font-semibold font-mono text-parang-text whitespace-nowrap">
        {value}
      </span>
    </div>
  );
}
