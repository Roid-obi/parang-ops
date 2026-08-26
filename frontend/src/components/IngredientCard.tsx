import { useEffect, useRef, useState } from "react";
import { MoreVertical, AlertTriangle, Clock, Pencil, Trash2 } from "lucide-react";
import { RawIngredient } from "../types/ingredient";
import {
  deriveStockTier,
  comparableLowStockThreshold,
  STOCK_TIER_CLASSNAMES,
  STOCK_TIER_LABELS,
} from "../utils/stockTier";

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

function daysUntil(iso?: string | null): number | null {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function formatRupiah(value?: number | null) {
  if (value === undefined || value === null) return null;
  return `Rp ${value.toLocaleString("id-ID")}`;
}

interface IngredientCardProps {
  ingredient: RawIngredient;
  onView: (ingredient: RawIngredient) => void;
  onEdit: (ingredient: RawIngredient) => void;
  onDelete: (ingredient: RawIngredient) => void;
}

export default function IngredientCard({
  ingredient,
  onView,
  onEdit,
  onDelete,
}: IngredientCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const expiryDays = daysUntil(ingredient.tanggalExpired);
  const isExpiringSoon = expiryDays !== null && expiryDays <= 5;
  const stockTier = deriveStockTier(
    ingredient.stok,
    comparableLowStockThreshold(ingredient.lowStockThreshold, ingredient)
  );

  return (
    <div
      onClick={() => onView(ingredient)}
      className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-5 flex flex-col cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all duration-150"
    >
      {/* Header: avatar + status */}
      <div className="flex items-start justify-between mb-4">
        <div className="w-12 h-12 rounded-full bg-gray-100 overflow-hidden flex items-center justify-center">
          {ingredient.imageUrl ? (
            <img
              src={ingredient.imageUrl}
              alt={ingredient.namaBahan}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-parang-subtle text-lg font-semibold">
              {ingredient.namaBahan.charAt(0)}
            </span>
          )}
        </div>
        <span
          className={`text-[10px] font-bold font-mono tracking-wide px-2.5 py-1 rounded-full ${STOCK_TIER_CLASSNAMES[stockTier]}`}
        >
          {STOCK_TIER_LABELS[stockTier]}
        </span>
      </div>

      {/* Name + category */}
      <h3 className="font-semibold text-parang-text">{ingredient.namaBahan}</h3>
      <p className="text-sm text-parang-subtle mb-4">
        {/* Inventory Type/Category, straight off the item's Stock List
            record — the old free-text stockCategory/subKategori pair
            was almost always blank, so this line just read "—". */}
        {[ingredient.inventoryCategory?.inventoryType, ingredient.inventoryCategory?.name]
          .filter(Boolean)
          .join(" / ") || "—"}
      </p>

      {/* Stock + last update */}
      <div className="flex items-center justify-between text-xs mb-3 pb-3 border-b border-parang-divider">
        <div>
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">
            Stok Gudang/Bar
          </p>
          <p
            className={`font-semibold font-mono ${
              stockTier === "IN_STOCK" ? "text-parang-text" : "text-status-low"
            }`}
          >
            {ingredient.stok} {ingredient.satuan}
          </p>
        </div>
        <div className="text-right">
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">
            Update Terakhir
          </p>
          <p className="font-medium text-parang-neutral font-mono">
            {formatDate(ingredient.updatedAt)}
          </p>
        </div>
      </div>

      {/* Footer: actual avg. cost, planned reference price, or expiry warning */}
      <div className="flex items-center justify-between">
        {expiryDays !== null && isExpiringSoon ? (
          <span className="flex items-center gap-1.5 text-status-low text-sm font-medium">
            {expiryDays <= 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Clock className="w-4 h-4" />
            )}
            {expiryDays <= 0
              ? "Expired today"
              : expiryDays === 1
              ? "Expired tomorrow"
              : `Expired in ${expiryDays} days`}
          </span>
        ) : ingredient.hargaBeli && ingredient.stok > 0 ? (
          <span className="text-sm text-parang-neutral">
            Avg. Cost/Unit: {formatRupiah(Math.round(ingredient.hargaBeli / ingredient.stok))}
          </span>
        ) : ingredient.pricePerUnit ? (
          <span className="text-sm text-parang-subtle">
            Planned: {formatRupiah(ingredient.pricePerUnit)}/unit
          </span>
        ) : (
          <span className="text-sm text-parang-subtle">—</span>
        )}

        {/* Three-dot menu: Edit / Delete */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="More actions"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 bottom-6 w-36 bg-white rounded-lg border border-parang-outline/40 shadow-lg py-1 z-10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onEdit(ingredient);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-parang-text hover:bg-gray-50"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onDelete(ingredient);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-status-error hover:bg-status-lowBg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
