import { Trash2 } from "lucide-react";
import { SupplierLinkedItem } from "../../types/supplier";
import { categoryPillClasses } from "../../utils/categoryPillColor";

interface LinkedInventoryTableProps {
  items: SupplierLinkedItem[];
  onRemove: (id: string) => void;
}

/**
 * The New/Edit Supplier modal's own "Linked Inventory Items" table
 * (Inventory Type / Category / Item / Delete) — purely a display of
 * whatever's currently in the form's `stockItemDetails`; adding rows
 * happens through Select Stock Items, never typed here directly.
 */
export default function LinkedInventoryTable({ items, onRemove }: LinkedInventoryTableProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-parang-outline/30 px-4 py-6 text-center text-sm text-parang-subtle">
        No inventory items linked yet.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-parang-outline/30 overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[480px] lg:min-w-0">
        <thead>
          <tr className="bg-accent-primary/5 text-left text-xs uppercase tracking-wide text-parang-subtle">
            <th className="px-4 py-2.5 font-semibold">Inventory Type</th>
            <th className="px-4 py-2.5 font-semibold">Category</th>
            <th className="px-4 py-2.5 font-semibold">Item</th>
            <th className="px-4 py-2.5 font-semibold w-12" />
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id} className={idx > 0 ? "border-t border-parang-divider" : ""}>
              <td className="px-4 py-3 text-parang-text whitespace-nowrap">{item.inventoryType || "—"}</td>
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
              <td className="px-4 py-3 font-semibold text-accent-primary whitespace-nowrap">
                {item.namaBahan}
              </td>
              <td className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  className="text-status-error hover:opacity-70"
                  aria-label={`Remove ${item.namaBahan}`}
                  title="Remove"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
