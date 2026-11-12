import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { fetchAllIngredients } from "../../api/ingredients";
import { SupplierLinkedItem } from "../../types/supplier";
import { categoryPillClasses } from "../../utils/categoryPillColor";
import useLockBodyScroll from "../useLockBodyScroll";
import { useDebouncedValue } from "../../utils/useDebouncedValue";

interface SelectStockItemsModalProps {
  /** Ids already linked, so re-opening this modal (e.g. to add more
   * items to a supplier that already has some) starts with the right
   * checkboxes pre-ticked instead of losing the existing selection. */
  initiallySelectedIds: string[];
  /** The supplier being edited, if any — its own already-linked items
   * stay selectable, everyone else's are hidden. Undefined when adding
   * a brand-new supplier (nothing is "ours" yet). */
  currentSupplierId?: string;
  onClose: () => void;
  onConfirm: (items: SupplierLinkedItem[]) => void;
}

/**
 * "Select Stock Items" — references Stock List directly (via the same
 * `fetchAllIngredients` the New Purchase/New Product modals already
 * use); there is deliberately no free-text "add a new item" path here
 * ("This modal references Stock List. Do NOT allow manual item
 * creation."). Multi-select via checkboxes, confirmed in one batch by
 * "Add Selected Items" — nothing is written back to the supplier
 * until that click; Cancel discards the whole selection change.
 */
export default function SelectStockItemsModal({
  initiallySelectedIds,
  currentSupplierId,
  onClose,
  onConfirm,
}: SelectStockItemsModalProps) {
  useLockBodyScroll();
  const [items, setItems] = useState<SupplierLinkedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  // Keyed by id, NOT a plain id set filtered against the visible rows:
  // `items` only ever holds the CURRENT search's results, so picking
  // something, searching again and picking something else used to drop
  // the first choice on confirm — the "can't add multiple items at
  // once" bug. Holding the chosen rows themselves makes the selection
  // survive any number of searches.
  const [selected, setSelected] = useState<Map<string, SupplierLinkedItem>>(new Map());

  useEffect(() => {
    setLoading(true);
    fetchAllIngredients(debouncedSearch)
      .then((rows) =>
        setItems(
          rows
            // One item, one supplier — anything another supplier
            // already claims isn't offered at all (the server refuses
            // it anyway). Our own existing links stay visible so they
            // can be unticked.
            .filter((r) =>
              (r.supplierLinks ?? []).every((l) => l.supplier.id === currentSupplierId)
            )
            .map((r) => ({
              id: r.id,
              namaBahan: r.namaBahan,
              satuan: r.satuan,
              inventoryType: r.inventoryCategory?.inventoryType ?? null,
              category: r.inventoryCategory?.name ?? null,
            }))
        )
      )
      .catch((err) => console.error("Failed to load stock items:", err))
      .finally(() => setLoading(false));
  }, [debouncedSearch, currentSupplierId]);

  // Seeds the pre-ticked rows once the first fetch lands — the parent
  // only passes ids, and the full rows live in `items`.
  useEffect(() => {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const item of items) {
        if (initiallySelectedIds.includes(item.id) && !next.has(item.id)) next.set(item.id, item);
      }
      return next;
    });
    // Deliberately keyed on `items` only: re-running on every parent
    // re-render would resurrect rows the user just unticked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  function toggle(item: SupplierLinkedItem) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  }

  function handleConfirm() {
    onConfirm([...selected.values()]);
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider shrink-0">
          <h2 className="text-xl font-bold text-parang-text">Select Stock Items</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-4 shrink-0">
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-md border border-parang-outline bg-white">
            <Search className="w-4 h-4 text-parang-subtle shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="w-full text-sm outline-none bg-transparent"
              autoFocus
            />
          </div>
        </div>

        <div className="px-4 sm:px-6 py-4 overflow-y-auto flex-1">
          {loading ? (
            <p className="text-sm text-parang-subtle">Loading stock items...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-parang-subtle">No stock items found.</p>
          ) : (
            <div className="rounded-lg border border-parang-outline/30 overflow-hidden">
              <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                    <th className="px-4 py-2.5 font-semibold">Inventory Type</th>
                    <th className="px-4 py-2.5 font-semibold">Category</th>
                    <th className="px-4 py-2.5 font-semibold">Item Name</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Select</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const checked = selected.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => toggle(item)}
                        className={`cursor-pointer hover:bg-gray-50 ${
                          idx > 0 ? "border-t border-parang-divider" : ""
                        }`}
                      >
                        <td className="px-4 py-3 text-parang-text whitespace-nowrap">
                          {item.inventoryType || "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {item.category ? (
                            <span
                              className={`inline-block text-xs font-medium px-2.5 py-1 rounded-full ${categoryPillClasses(
                                item.category
                              )}`}
                            >
                              {item.category}
                            </span>
                          ) : (
                            <span className="text-parang-subtle">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-parang-text whitespace-nowrap">
                          {item.namaBahan}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(item)}
                            onClick={(e) => e.stopPropagation()}
                            className="w-4 h-4 accent-accent-primary cursor-pointer"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-t border-parang-divider shrink-0">
          <p className="text-sm text-parang-text">
            <span className="font-semibold text-accent-primary">{selected.size}</span> item
            {selected.size === 1 ? "" : "s"} selected
            {/* Counts every pick across searches, not just what's on
                screen right now. */}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
            >
              Add Selected Items
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
