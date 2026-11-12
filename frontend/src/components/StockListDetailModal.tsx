import { useEffect, useState } from "react";
import { X, Pencil, Trash2 } from "lucide-react";
import { RawIngredient } from "../types/ingredient";
import { displaySupplierInfo } from "../utils/supplierInfo";
import { fetchActivityLog } from "../api/activityLog";
import { ActivityLogEntry, EMPTY_ACTIVITY_LOG_FILTERS } from "../types/activityLog";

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

function formatRupiah(value?: number | null) {
  if (value === undefined || value === null) return "—";
  return `Rp ${value.toLocaleString("id-ID")}`;
}

const ACTIVITY_ACTION_BADGE_STYLES: Record<ActivityLogEntry["action"], string> = {
  CREATE: "bg-status-instockBg text-status-instock",
  UPDATE: "bg-amber-100 text-amber-800",
  DELETE: "bg-status-lowBg text-status-low",
};

const ACTIVITY_ACTION_LABELS: Record<ActivityLogEntry["action"], string> = {
  CREATE: "Dibuat",
  UPDATE: "Diubah",
  DELETE: "Dihapus",
};

function formatChangeValue(v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
}

interface StockListDetailModalProps {
  ingredient: RawIngredient;
  onClose: () => void;
  onEdit: (ingredient: RawIngredient) => void;
  onDelete: (ingredient: RawIngredient) => void;
}

/**
 * Stock List's row-click detail view — fundamental planning data
 * only, matching the "Add New Stock" form's own fields (Item Name,
 * Stock Planned, Trigger Level, Price/Unit, Total Value, Supplier,
 * Contact). Deliberately no Category/Sub-Category (dropped per an
 * explicit request — the table's own Inventory Type/Category columns
 * already cover that grouping), no photo, no Cost Group, no Expiry
 * Date, and no Record Purchase/Adjust Stock actions or Usage History
 * (stock movements) — those all belong to the actual purchased stock,
 * which now lives on the Stock Purchase page instead. The "Riwayat
 * Perubahan" section below is a different thing: a field-level
 * create/update/delete audit trail for this definitional record itself
 * (see ActivityLog / GET /api/activity-log), not a stock movement log.
 */
export default function StockListDetailModal({
  ingredient,
  onClose,
  onEdit,
  onDelete,
}: StockListDetailModalProps) {
  const totalValue =
    ingredient.pricePerUnit != null
      ? ingredient.stockPlanned * ingredient.pricePerUnit
      : null;
  const supplierInfo = displaySupplierInfo(ingredient);

  const [history, setHistory] = useState<ActivityLogEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    fetchActivityLog("", 1, 10, { ...EMPTY_ACTIVITY_LOG_FILTERS, entityType: "RawIngredient" }, ingredient.id)
      .then((data) => {
        if (!cancelled) setHistory(data.items);
      })
      .catch((err) => console.error("Failed to load change history:", err))
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ingredient.id]);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">{ingredient.namaBahan}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Detail
              label="Stock Planned"
              value={`${ingredient.stockPlanned} ${ingredient.planningUnit || ingredient.satuan}`}
              mono
            />
            <Detail
              label="Trigger Level"
              value={`${ingredient.lowStockThreshold} ${ingredient.planningUnit || ingredient.satuan}`}
              mono
            />
            <Detail
              label={`Price per ${ingredient.planningUnit || ingredient.satuan} (IDR)`}
              value={formatRupiah(ingredient.pricePerUnit)}
              mono
              hint="Planned/budget reference — set here on Stock List."
            />
            <Detail
              label={`Actual Cost per ${ingredient.satuan} (IDR)`}
              value={
                ingredient.hargaBeli && ingredient.stok > 0
                  ? formatRupiah(Math.round(ingredient.hargaBeli / ingredient.stok))
                  : "—"
              }
              mono
              hint={
                ingredient.hargaBeli && ingredient.stok > 0
                  ? "Real weighted-average cost, from Stock Purchase — this is what actually feeds Product COGS."
                  : "No cost basis yet — hasn't been purchased via Stock Purchase."
              }
            />
            <Detail label="Total Value (IDR)" value={formatRupiah(totalValue)} mono />
            {ingredient.planningUnit && (
              <Detail
                label="Weight per Pack"
                value={
                  ingredient.weightPerPack
                    ? `${ingredient.weightPerPack} ${ingredient.weightPerPackUnit || ""}`
                    : "—"
                }
                mono
              />
            )}
            <Detail
              label="Supplier"
              value={
                supplierInfo.name
                  ? `${supplierInfo.name}${supplierInfo.count > 1 ? ` +${supplierInfo.count - 1} more` : ""}`
                  : "—"
              }
            />
            <Detail label="Contact Person" value={supplierInfo.contactPerson || "—"} />
            <Detail label="Phone" value={supplierInfo.phone || "—"} />
          </div>

          {ingredient.planningUnit && (
            <p className="flex items-start gap-1.5 text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2 mt-4">
              {ingredient.weightPerPack &&
              ingredient.weightPerPackUnit?.trim().toLowerCase() ===
                ingredient.satuan.trim().toLowerCase()
                ? `Planned by pack — 1 pack = ${ingredient.weightPerPack} ${ingredient.satuan}, so the low-stock trigger converts automatically.`
                : `Planned by pack — Actual Stock (tracked on Stock Purchase) stays in ${ingredient.satuan}. The low-stock trigger can't auto-convert until Weight per Pack is filled in using that same unit.`}
            </p>
          )}

          <p className="text-xs text-parang-subtle mt-5 pt-4 border-t border-parang-divider font-mono">
            Last updated {formatDateTime(ingredient.updatedAt)}
          </p>

          <div className="mt-5 pt-4 border-t border-parang-divider">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
              Riwayat Perubahan
            </p>
            {historyLoading ? (
              <p className="text-sm text-parang-subtle">Loading...</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-parang-subtle">Belum ada riwayat perubahan.</p>
            ) : (
              <div className="border border-parang-divider rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                {history.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`px-3.5 py-2.5 text-sm ${idx % 2 === 1 ? "bg-gray-50/60" : ""}`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${ACTIVITY_ACTION_BADGE_STYLES[entry.action]}`}
                      >
                        {ACTIVITY_ACTION_LABELS[entry.action]}
                      </span>
                      <span className="text-parang-subtle text-xs font-mono whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </span>
                      <span className="text-xs text-parang-subtle ml-auto">by {entry.actorName}</span>
                    </div>
                    {entry.changes && entry.changes.length > 0 && (
                      <div className="space-y-0.5 mt-1">
                        {entry.changes.map((c, i) => (
                          <p key={i} className="text-xs font-mono text-parang-text">
                            <span className="text-parang-subtle">{c.field}:</span>{" "}
                            {formatChangeValue(c.from)} <span className="text-parang-subtle">→</span>{" "}
                            <span className="font-semibold">{formatChangeValue(c.to)}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-xl">
          <button
            type="button"
            onClick={() => onDelete(ingredient)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-status-error text-status-error text-sm font-medium hover:bg-status-lowBg"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onEdit(ingredient)}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
          >
            <Pencil className="w-4 h-4" />
            Edit Item
          </button>
        </div>
      </div>
    </div>
  );
}

function Detail({
  label,
  value,
  mono = false,
  hint,
}: {
  label: string;
  value: string;
  mono?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1 font-mono">
        {label}
      </p>
      <p className={`text-sm font-medium text-parang-text ${mono ? "font-mono" : ""}`}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-parang-subtle mt-0.5">{hint}</p>}
    </div>
  );
}
