import { useEffect, useState } from "react";
import { X, Pencil, Trash2, SlidersHorizontal } from "lucide-react";
import { RawIngredient, COST_GROUP_LABELS } from "../types/ingredient";
import { USAGE_HISTORY_KIND_LABELS, UsageHistoryEntry } from "../types/rawIngredientStock";
import { comparableLowStockThreshold } from "../utils/stockTier";
import { fetchUsageHistory } from "../api/ingredients";
import StatusBadge from "./StatusBadge";
import AdjustStockModal from "./AdjustStockModal";

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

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

const KIND_BADGE_STYLES: Record<UsageHistoryEntry["kind"], string> = {
  PREP_LOG_CONSUMPTION: "bg-info-container text-parang-text",
  REPACK_CONSUMPTION: "bg-purple-100 text-purple-700",
  SALE_CONSUMPTION: "bg-blue-50 text-blue-700",
  PURCHASE: "bg-status-instockBg text-status-instock",
  ADJUSTMENT: "bg-amber-100 text-amber-800",
};

interface IngredientDetailModalProps {
  ingredient: RawIngredient;
  onClose: () => void;
  onEdit: (ingredient: RawIngredient) => void;
  onDelete: (ingredient: RawIngredient) => void;
  /** Fires whenever a purchase or adjustment changes this ingredient's
   * stock, so the page behind this modal can refresh its own list. */
  onChanged?: (ingredient: RawIngredient) => void;
}

export default function IngredientDetailModal({
  ingredient: initialIngredient,
  onClose,
  onEdit,
  onDelete,
  onChanged,
}: IngredientDetailModalProps) {
  const [ingredient, setIngredient] = useState(initialIngredient);
  const [history, setHistory] = useState<UsageHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);

  function loadHistory() {
    setHistoryLoading(true);
    fetchUsageHistory(ingredient.id)
      .then(setHistory)
      .catch((err) => console.error("Failed to load usage history:", err))
      .finally(() => setHistoryLoading(false));
  }

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleStockChanged(updated: RawIngredient) {
    setIngredient(updated);
    loadHistory();
    onChanged?.(updated);
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">
            Ingredient Details
          </h2>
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
          {/* Photo + name + status */}
          <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 rounded-full bg-gray-100 overflow-hidden flex items-center justify-center shrink-0">
              {ingredient.imageUrl ? (
                <img
                  src={ingredient.imageUrl}
                  alt={ingredient.namaBahan}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-parang-subtle text-2xl font-semibold">
                  {ingredient.namaBahan.charAt(0)}
                </span>
              )}
            </div>
            <div className="flex-1">
              <h3 className="text-xl font-bold text-parang-text">
                {ingredient.namaBahan}
              </h3>
              <p className="text-sm text-parang-subtle">
                {[ingredient.stockCategory, ingredient.subKategori].filter(Boolean).join(" / ") || "—"}
              </p>
            </div>
            <StatusBadge status={ingredient.status} />
          </div>

          {/* Stock action — Adjust Stock is the only correction path
              left here; actual purchases now only happen via New
              Purchase / Unplanned Purchase on the Stock Purchase page. */}
          <div className="flex items-center gap-2 mb-6">
            <button
              type="button"
              onClick={() => setAdjustModalOpen(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Adjust Stock
            </button>
          </div>

          {/* Detail grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Detail label="Cost Group" value={COST_GROUP_LABELS[ingredient.costGroup]} />

            <Detail
              label="Stock Planned (this month)"
              value={`${ingredient.stockPlanned} ${ingredient.planningUnit || ingredient.satuan}`}
              mono
              hint="Stock List's target — a plan, not actual stock."
            />
            <Detail
              label="Actual Stock on Hand"
              value={`${ingredient.stok} ${ingredient.satuan}`}
              mono
              hint="From Stock Purchase — real purchases only."
            />
            <Detail
              label={`Reference Price/${ingredient.planningUnit || ingredient.satuan}`}
              value={formatRupiah(ingredient.pricePerUnit)}
              mono
            />
            <Detail
              label="Actual Avg. Cost/Unit"
              value={
                ingredient.hargaBeli && ingredient.stok > 0
                  ? formatRupiah(Math.round(ingredient.hargaBeli / ingredient.stok))
                  : "—"
              }
              mono
            />
            <Detail
              label="Low Stock Trigger"
              value={`${ingredient.lowStockThreshold} ${
                ingredient.lowStockThresholdUnit === "BASE"
                  ? ingredient.satuan
                  : ingredient.planningUnit || ingredient.satuan
              }`}
              mono
              hint={
                ingredient.planningUnit && ingredient.lowStockThresholdUnit !== "BASE"
                  ? `Trigger level is ${ingredient.lowStockThreshold} ${ingredient.planningUnit} (equivalent to ${comparableLowStockThreshold(ingredient.lowStockThreshold, ingredient)} ${ingredient.satuan}).`
                  : undefined
              }
            />
            <Detail
              label="Last Purchase Date"
              value={formatDate(ingredient.tanggalBeli)}
              mono
            />
            <Detail label="Last Purchased By" value={ingredient.dibeliOleh || "—"} />
            <Detail label="Supplier" value={ingredient.supplier || "—"} />
            <Detail label="Supplier Contact" value={ingredient.supplierContact || "—"} />
            <Detail
              label="Last Updated"
              value={formatDateTime(ingredient.updatedAt)}
              mono
            />
          </div>

          {/* Usage History */}
          <div className="mt-6 pt-4 border-t border-parang-divider">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
              Usage History
            </p>
            {historyLoading ? (
              <p className="text-sm text-parang-subtle">Loading history...</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-parang-subtle">No recorded movements yet.</p>
            ) : (
              <div className="border border-parang-divider rounded-lg overflow-hidden">
                {history.map((entry, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
                      idx % 2 === 1 ? "bg-gray-50/60" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${KIND_BADGE_STYLES[entry.kind]}`}
                        >
                          {USAGE_HISTORY_KIND_LABELS[entry.kind]}
                        </span>
                        <span className="text-parang-subtle text-xs font-mono whitespace-nowrap">
                          {formatDateTime(entry.date)}
                        </span>
                      </div>
                      <p className="text-parang-text truncate">{entry.label}</p>
                      {entry.recordedBy && (
                        <p className="text-xs text-parang-subtle">by {entry.recordedBy}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono font-semibold ${
                          entry.quantity >= 0 ? "text-status-instock" : "text-status-low"
                        }`}
                      >
                        {entry.quantity >= 0 ? "+" : ""}
                        {entry.quantity} {ingredient.satuan}
                      </p>
                      <p className="text-xs text-parang-subtle font-mono">
                        {entry.cost >= 0 ? "+" : ""}
                        {formatRupiah(entry.cost)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-parang-subtle mt-5 pt-4 border-t border-parang-divider font-mono">
            Record created {formatDateTime(ingredient.createdAt)}
          </p>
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
            Edit Ingredient
          </button>
        </div>
      </div>

      {adjustModalOpen && (
        <AdjustStockModal
          ingredient={ingredient}
          onClose={() => setAdjustModalOpen(false)}
          onSaved={handleStockChanged}
        />
      )}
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
      {hint && <p className="text-xs text-parang-subtle mt-0.5">{hint}</p>}
    </div>
  );
}
