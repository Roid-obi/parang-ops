import { useEffect, useRef, useState } from "react";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";
import { Menu, MENU_SEGMENT_BADGE_LABELS, MenuSegment } from "../types/menu";

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
}

const SEGMENT_BADGE_STYLES: Record<MenuSegment, string> = {
  ESPRESSO_BASED: "bg-amber-100 text-amber-800",
  NON_COFFEE: "bg-orange-100 text-orange-700",
  PASTRY_FOOD: "bg-rose-100 text-rose-700",
};

interface MenuCardProps {
  menu: Menu;
  onView: (menu: Menu) => void;
  onEdit: (menu: Menu) => void;
  onDelete: (menu: Menu) => void;
}

export default function MenuCard({ menu, onView, onEdit, onDelete }: MenuCardProps) {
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

  return (
    <div
      onClick={() => onView(menu)}
      className="bg-white rounded-lg border border-parang-outline/30 shadow-sm flex flex-col cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden"
    >
      <div className="p-5">
        {/* Badge + menu */}
        <div className="flex items-start justify-between mb-3">
          <span
            className={`text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full ${SEGMENT_BADGE_STYLES[menu.segment]}`}
          >
            {MENU_SEGMENT_BADGE_LABELS[menu.segment].toUpperCase()}
          </span>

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
              <div className="absolute right-0 top-6 w-36 bg-white rounded-lg border border-parang-outline/40 shadow-lg py-1 z-10">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onEdit(menu);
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
                    onDelete(menu);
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

        {/* Name */}
        <h3 className="font-bold text-lg text-parang-text mb-3">{menu.menuName}</h3>

        {/* Ingredients */}
        <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
          Ingredients
        </p>
        <ul className="space-y-1 mb-4">
          {menu.ingredients.map((mi) => (
            <li key={mi.id} className="flex items-center justify-between text-sm">
              <span className="text-parang-text truncate pr-2">{mi.namaBahan}</span>
              <span className="text-parang-subtle font-mono whitespace-nowrap">
                {mi.quantity} {mi.satuan}
              </span>
            </li>
          ))}
        </ul>

        {/* COGS + Selling Price */}
        <div className="flex items-center justify-between pt-3 border-t border-parang-divider">
          <div>
            <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1 font-mono">
              Total COGS
            </p>
            <p className="font-semibold font-mono text-parang-text">
              {formatRupiah(menu.totalCogs)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1 font-mono">
              Selling Price
            </p>
            <p className="font-semibold font-mono text-parang-text">
              {formatRupiah(menu.sellingPrice)}
            </p>
          </div>
        </div>
      </div>

      {/* Margin footer bar */}
      <div className="bg-info-container px-5 py-3">
        <span className="text-sm font-medium text-parang-text">
          Margin: {marginPercentDisplay(menu.costPercentage)}%
        </span>
      </div>
    </div>
  );
}

/** Margin % = 100 - Cost %, formatted with an Indonesian decimal comma
 * to match the reference screenshot ("Margin: 61,15%"). */
function marginPercentDisplay(costPercentage: number): string {
  const marginPct = Math.max(0, 100 - costPercentage);
  return marginPct.toFixed(2).replace(".", ",");
}
