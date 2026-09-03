import { X, Pencil, Trash2 } from "lucide-react";
import { Menu, MENU_SEGMENT_LABELS } from "../types/menu";

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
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

interface MenuDetailModalProps {
  menu: Menu;
  onClose: () => void;
  onEdit: (menu: Menu) => void;
  onDelete: (menu: Menu) => void;
}

export default function MenuDetailModal({
  menu,
  onClose,
  onEdit,
  onDelete,
}: MenuDetailModalProps) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">Product Details</h2>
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
          {/* Name + SKU + price */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-xl font-bold text-parang-text">{menu.menuName}</h3>
              <p className="text-sm text-parang-subtle font-mono">
                {menu.majooSku || "No SKU"}
              </p>
              <p className="text-xs text-parang-subtle">
                {MENU_SEGMENT_LABELS[menu.segment]}
              </p>
            </div>
            <span className="text-lg font-bold font-mono text-parang-text">
              {formatRupiah(menu.sellingPrice)}
            </span>
          </div>

          {/* Ingredient breakdown */}
          <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
            Recipe Ingredients
          </p>
          <div className="border border-parang-divider rounded-lg overflow-hidden mb-6">
            {menu.ingredients.map((mi, idx) => (
              <div
                key={mi.id}
                className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                  idx % 2 === 1 ? "bg-gray-50/60" : ""
                }`}
              >
                <div>
                  <p className="font-medium text-parang-text">{mi.namaBahan}</p>
                  <p className="text-xs text-parang-subtle">
                    {mi.sourceType === "RAW"
                      ? "Stock"
                      : mi.sourceType === "REPACKED" || mi.sourceType === "PACKED"
                      ? "Repack"
                      : "Prep"}{" "}
                    · {mi.quantity} {mi.satuan}
                  </p>
                </div>
                <p className="font-mono text-parang-text">{formatRupiah(mi.costAtUse)}</p>
              </div>
            ))}
          </div>

          {/* Profitability Analysis */}
          <div className="bg-info-container rounded-lg p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-4">
              Profitability Analysis
            </p>

            {/* Level 4 of the cost hierarchy — derived from the linked
                Prep Items on every read, never manually entered. */}
            <div className="grid grid-cols-3 gap-4 mb-4 pb-4 border-b border-parang-outline/30">
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Reference Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-text">
                  {formatRupiah(menu.referenceCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Current Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-text">
                  {formatRupiah(menu.currentCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Total Recipe Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-text">
                  {formatRupiah(menu.totalRecipeCost)}
                </p>
              </div>
            </div>

            {menu.wasteBufferAmount > 0 && (
              <p className="text-xs text-parang-subtle mb-4 font-mono">
                {formatRupiah(menu.ingredientCost)} (ingredients) +{" "}
                {formatRupiah(menu.wasteBufferAmount)} (waste buffer
                {menu.wasteBufferMode === "PERCENTAGE" ? `, ${menu.wasteBufferValue}%` : ""}) ={" "}
                {formatRupiah(menu.totalCogs)}
              </p>
            )}

            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Total COGS
                </p>
                <p className="text-lg font-bold text-parang-text">
                  {formatRupiah(menu.totalCogs)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Margin
                </p>
                <p
                  className={`text-lg font-bold ${
                    menu.margin >= 0 ? "text-status-instock" : "text-status-low"
                  }`}
                >
                  {formatRupiah(menu.margin)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Cost Percentage
                </p>
                <p className="text-lg font-bold text-parang-text">
                  {menu.costPercentage.toFixed(0)}%
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-parang-subtle mt-5 pt-4 border-t border-parang-divider font-mono">
            Last updated {formatDateTime(menu.updatedAt)} · Created{" "}
            {formatDateTime(menu.createdAt)}
          </p>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-xl">
          <button
            type="button"
            onClick={() => onDelete(menu)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-status-error text-status-error text-sm font-medium hover:bg-status-lowBg"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onEdit(menu)}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
          >
            <Pencil className="w-4 h-4" />
            Edit Product
          </button>
        </div>
      </div>
    </div>
  );
}
