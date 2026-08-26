import { MoreVertical } from "lucide-react";
import { PreparedIngredient } from "../../types/preparedIngredient";

function formatDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * One Preparation Log card — a prep item's accumulated stock pool.
 *
 * Everything shown is derived: the name and category come from the
 * recipe, Stock Qty is what every batch of it has produced minus what
 * sales have consumed, and the ingredient line is the recipe's own
 * list. In/Out of stock is simply whether anything is left.
 */
export default function PrepLogCard({
  item,
  onView,
  onDelete,
}: {
  item: PreparedIngredient;
  onView: (item: PreparedIngredient) => void;
  onDelete: (item: PreparedIngredient) => void;
}) {
  const inStock = item.stok > 0;
  const [first, ...rest] = item.ingredients;

  return (
    <div
      onClick={() => onView(item)}
      className="bg-white rounded-lg border border-parang-outline/30 hover:shadow-md transition-shadow cursor-pointer flex flex-col"
    >
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-parang-text truncate">{item.name}</h3>
            <p className="text-sm text-parang-subtle truncate">{item.prepCategoryName || "—"}</p>
          </div>
          <span
            className={`text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full uppercase whitespace-nowrap shrink-0 ${
              inStock
                ? "bg-status-instockBg text-status-instock"
                : "bg-status-lowBg text-status-low"
            }`}
          >
            {inStock ? "In Stock" : "Out of Stock"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 py-4 border-t border-parang-divider">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1">
            Stock Qty
          </p>
          <p
            className={`text-base font-bold font-mono ${
              inStock ? "text-parang-text" : "text-status-low"
            }`}
          >
            {Number(item.stok.toFixed(2))} {item.satuan}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1">
            Last Update
          </p>
          <p className="text-base font-medium text-parang-text">
            {formatDateTime(item.lastLoggedAt ?? item.updatedAt)}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-parang-divider mt-auto">
        <p className="text-sm text-parang-subtle truncate">
          Ingredients: {first ? first.name : "—"}
          {rest.length > 0 && `, +${rest.length} More...`}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(item);
          }}
          className="text-parang-subtle hover:text-status-error shrink-0"
          aria-label={`Delete ${item.name}`}
          title="Delete this prep stock and its log history"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
