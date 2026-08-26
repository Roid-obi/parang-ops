import { useEffect, useState } from "react";
import { X, Pencil, Trash2 } from "lucide-react";
import { PackedStock } from "../types/packedStock";
import { InStockBadge } from "./StatusBadge";
import UsageHistoryPanel from "./UsageHistoryPanel";
import { fetchPackedStockUsageHistory } from "../api/packedStock";
import { UsageHistoryEntry } from "../types/rawIngredientStock";

function formatDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** Unit cost (per weightUnit) and cost per pack, both derived from the
 * source ingredient's real purchase cost basis (hargaBeli / stok) —
 * not the Stock List's planned reference price. A repack doesn't
 * re-price anything, so this is exactly what Prep Log and Product
 * both use when this pack is consumed downstream — showing it here
 * too means the actual per-unit price is knowable at every stage, not
 * just hidden until a Product's COGS preview. Null (shown as "—")
 * until the source ingredient has actually been purchased at least
 * once via Stock Purchase. */
function deriveCost(packedStock: PackedStock): { perUnit: number; perPack: number } | null {
  const source = packedStock.sourceIngredient;
  if (!source?.hargaBeli || !source.stok) return null;
  const perUnit = source.hargaBeli / source.stok;
  return { perUnit, perPack: perUnit * packedStock.weightPerPack };
}

interface PackedStockDetailModalProps {
  packedStock: PackedStock;
  onClose: () => void;
  onEdit: (item: PackedStock) => void;
  onDelete: (item: PackedStock) => void;
}

/** Repacked Stock's card-click detail view. Stock ID (the cosmetic
 * `stockCode`) is intentionally left off — see RepackedStockCard,
 * which drops it from the card footer too. */
export default function PackedStockDetailModal({
  packedStock,
  onClose,
  onEdit,
  onDelete,
}: PackedStockDetailModalProps) {
  const cost = deriveCost(packedStock);
  const [history, setHistory] = useState<UsageHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    setHistoryLoading(true);
    fetchPackedStockUsageHistory(packedStock.id)
      .then(setHistory)
      .catch((err) => console.error("Failed to load usage history:", err))
      .finally(() => setHistoryLoading(false));
  }, [packedStock.id]);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">{packedStock.packName}</h2>
            <p className="text-sm text-parang-subtle">
              {[
                packedStock.sourceIngredient?.stockCategory,
                packedStock.sourceIngredient?.subKategori,
              ]
                .filter(Boolean)
                .join(" / ") || "—"}
            </p>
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

        <div className="px-6 py-5">
          <div className="flex items-center gap-2 mb-6">
            <InStockBadge inStock={packedStock.stok > 0} />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Detail
              label="Source Ingredient"
              value={packedStock.sourceIngredient?.namaBahan || "—"}
            />
            <Detail label="Stock Qty" value={`${packedStock.stok} pack(s)`} mono />
            <Detail
              label="Weight per Pack"
              value={`${packedStock.weightPerPack} ${packedStock.weightUnit}`}
              mono
            />
            <Detail
              label="Total Weight"
              value={`${(packedStock.stok * packedStock.weightPerPack).toLocaleString("id-ID")} ${packedStock.weightUnit}`}
              mono
            />
            <Detail
              label={`Cost/${packedStock.weightUnit}`}
              value={cost ? formatRupiah(cost.perUnit) : "—"}
              mono
              hint={
                cost
                  ? undefined
                  : "Source ingredient hasn't been purchased yet (see Stock Purchase)."
              }
            />
            <Detail label="Cost/Pack" value={cost ? formatRupiah(cost.perPack) : "—"} mono />
            <Detail
              label="Total Value (on hand)"
              value={cost ? formatRupiah(cost.perPack * packedStock.stok) : "—"}
              mono
            />
            <Detail label="Packed By" value={packedStock.packedBy || "—"} />
            <Detail label="Packed At" value={formatDateTime(packedStock.packedAt)} mono />
          </div>

          {/* Usage History — what created these packs and what has
              drawn them down since, in packs. */}
          <div className="mt-6 pt-4 border-t border-parang-divider">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
              Usage History
            </p>
            <UsageHistoryPanel
              entries={history}
              unit="packs"
              loading={historyLoading}
              emptyMessage="No movements yet — nothing has consumed these packs."
            />
          </div>

          <p className="text-xs text-parang-subtle mt-5 pt-4 border-t border-parang-divider font-mono">
            Last updated {formatDateTime(packedStock.updatedAt)}
          </p>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-xl">
          <button
            type="button"
            onClick={() => onDelete(packedStock)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-status-error text-status-error text-sm font-medium hover:bg-status-lowBg"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onEdit(packedStock)}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
          >
            <Pencil className="w-4 h-4" />
            Edit Pack Name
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
