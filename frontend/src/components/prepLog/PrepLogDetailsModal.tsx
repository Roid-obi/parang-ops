import { useEffect, useState } from "react";
import { X, Trash2 } from "lucide-react";
import { PreparedIngredient } from "../../types/preparedIngredient";
import { PrepLog } from "../../types/prepLog";
import { UsageHistoryEntry } from "../../types/rawIngredientStock";
import { fetchPreparedUsageHistory } from "../../api/preparedIngredients";
import { fetchPrepLogsForStock } from "../../api/prepLogs";
import UsageHistoryPanel from "../UsageHistoryPanel";
import { MONTH_NAMES, formatBatchRange } from "./prepBatchUtils";

function formatDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface PrepLogDetailsModalProps {
  item: PreparedIngredient;
  onClose: () => void;
  onDelete: (item: PreparedIngredient) => void;
}

/**
 * Card-click detail view for a prep stock pool: the recipe's own
 * fields and ingredient list, the batches logged against it, and the
 * merged Usage History (batches in, sales out).
 */
export default function PrepLogDetailsModal({
  item,
  onClose,
  onDelete,
}: PrepLogDetailsModalProps) {
  const [batches, setBatches] = useState<PrepLog[]>([]);
  const [history, setHistory] = useState<UsageHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchPrepLogsForStock(item.id), fetchPreparedUsageHistory(item.id)])
      .then(([logs, entries]) => {
        setBatches(logs);
        setHistory(entries);
      })
      .catch((err) => console.error("Failed to load prep stock detail:", err))
      .finally(() => setLoading(false));
  }, [item.id]);

  const inStock = item.stok > 0;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">{item.name}</h2>
            <p className="text-sm text-parang-subtle">{item.prepCategoryName || "—"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
            <Detail
              label="Stock Qty"
              value={`${Number(item.stok.toFixed(2))} ${item.satuan}`}
              mono
            />
            <div>
              <DetailLabel>Status</DetailLabel>
              <span
                className={`inline-block text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full uppercase ${
                  inStock
                    ? "bg-status-instockBg text-status-instock"
                    : "bg-status-lowBg text-status-low"
                }`}
              >
                {inStock ? "In Stock" : "Out of Stock"}
              </span>
            </div>
            <Detail
              label="Unit Cost"
              value={item.unitCost ? `Rp ${item.unitCost.toLocaleString("id-ID")}` : "—"}
              mono
            />
            <Detail label="Last Update" value={formatDateTime(item.lastLoggedAt)} />
          </div>

          {/* Recipe ingredients */}
          <div>
            <DetailLabel>Ingredients (per batch)</DetailLabel>
            {item.ingredients.length === 0 ? (
              <p className="text-sm text-parang-subtle">—</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {item.ingredients.map((ing) => (
                  <li key={ing.id} className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-parang-text">{ing.name}</span>
                    <span className="font-mono text-parang-text whitespace-nowrap">
                      {ing.qty} {ing.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Batches */}
          <div>
            <DetailLabel>Prep Batches</DetailLabel>
            {loading ? (
              <p className="text-sm text-parang-subtle mt-1.5">Loading...</p>
            ) : batches.length === 0 ? (
              <p className="text-sm text-parang-subtle mt-1.5">No batches logged yet.</p>
            ) : (
              <div className="border border-parang-divider rounded-lg overflow-hidden mt-1.5">
                <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                  <thead>
                    <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                      <th className="px-4 py-2 font-semibold">Date</th>
                      <th className="px-4 py-2 font-semibold">Batch</th>
                      <th className="px-4 py-2 font-semibold">Produced</th>
                      <th className="px-4 py-2 font-semibold">Prepped by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={b.id} className="border-t border-parang-divider">
                        <td className="px-4 py-2.5 text-parang-text whitespace-nowrap">
                          {formatDateTime(b.createdAt)}
                        </td>
                        <td className="px-4 py-2.5 text-parang-text whitespace-nowrap">
                          {b.prepBatch ? (
                            <>
                              Batch {b.prepBatch.batchNumber}
                              <span className="block text-xs text-parang-subtle">
                                {MONTH_NAMES[b.prepBatch.month - 1].slice(0, 3)} {b.prepBatch.year} ·{" "}
                                {formatBatchRange(b.prepBatch)}
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-parang-text whitespace-nowrap">
                          {b.totalOutputQuantity} {b.outputUnit}
                        </td>
                        <td className="px-4 py-2.5 text-parang-text whitespace-nowrap">
                          {b.assignedStaff || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>

          {/* Usage history */}
          <div>
            <DetailLabel>Usage History</DetailLabel>
            <div className="mt-1.5">
              <UsageHistoryPanel
                entries={history}
                unit={item.satuan}
                loading={loading}
                emptyMessage="No movements yet."
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-lg">
          <button
            type="button"
            onClick={() => onDelete(item)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-status-error text-status-error text-sm font-medium hover:bg-status-lowBg"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function DetailLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">{children}</p>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <DetailLabel>{label}</DetailLabel>
      <p className={`text-sm font-medium text-parang-text mt-1 ${mono ? "font-mono" : ""}`}>
        {value}
      </p>
    </div>
  );
}
