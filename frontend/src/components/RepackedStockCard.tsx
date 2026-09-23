import { useEffect, useRef, useState } from "react";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";
import { PackedStock } from "../types/packedStock";
import { InStockBadge } from "./StatusBadge";
import { derivePackedStockCost, packedStockClassification } from "../utils/packedStockCost";

function formatDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

interface RepackedStockCardProps {
  packedStock: PackedStock;
  onView: (item: PackedStock) => void;
  onEdit: (item: PackedStock) => void;
  onDelete: (item: PackedStock) => void;
}

export default function RepackedStockCard({
  packedStock,
  onView,
  onEdit,
  onDelete,
}: RepackedStockCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const cost = derivePackedStockCost(packedStock);
  const blend = (packedStock.ingredients?.length ?? 0) > 1 ? packedStock.ingredients! : null;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div
      onClick={() => onView(packedStock)}
      className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-5 flex flex-col cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all duration-150"
    >
      <div className="flex items-start justify-between mb-2">
        <h3 className="font-bold text-parang-text">{packedStock.packName}</h3>
        <InStockBadge inStock={packedStock.stok > 0} />
      </div>
      {/* Inventory Type / Category off the source items' linked
          InventoryCategory — the same pair Stock List's first two
          columns show, combined across a blend. */}
      <p className="text-sm text-parang-subtle mb-4 truncate">
        {packedStockClassification(packedStock)}
      </p>
      {blend && (
        <p className="-mt-3 mb-4 text-xs text-parang-subtle truncate">
          Blend:{" "}
          {blend
            .map((part) => `${part.rawIngredient.namaBahan} ${part.quantityPerPack} ${part.rawIngredient.satuan}`)
            .join(" + ")}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 text-xs mb-3 pb-3 border-b border-parang-divider">
        <div>
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">Stock Qty</p>
          <p
            className={`font-semibold font-mono ${
              packedStock.stok <= 0 ? "text-status-low" : "text-parang-text"
            }`}
          >
            {packedStock.stok} PACK
          </p>
        </div>
        <div className="text-right">
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">
            Cost/{packedStock.weightUnit}
          </p>
          <p
            className="font-semibold font-mono text-parang-text"
            title={
              cost === null
                ? "Source ingredient hasn't been purchased yet (see Stock Purchase) — no cost basis to derive this from."
                : "Real cost from Stock Purchase — this is what flows into Prep Log and Product COGS."
            }
          >
            {cost === null ? "—" : formatRupiah(cost.perUnit)}
          </p>
        </div>
        <div>
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">Cost/Pack</p>
          <p className="font-medium font-mono text-parang-subtle">
            {cost === null ? "—" : formatRupiah(cost.perPack)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-parang-subtle uppercase tracking-wide mb-1 font-mono">Last Update</p>
          <p className="font-medium text-parang-neutral font-mono">
            {formatDateTime(packedStock.updatedAt)}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end">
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
                  onEdit(packedStock);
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
                  onDelete(packedStock);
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
