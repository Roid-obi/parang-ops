import { useState } from "react";
import { CategoryFilterState, CategoryStatus, CATEGORY_STATUS_LABELS } from "../types/category";

const STATUS_OPTIONS = Object.entries(CATEGORY_STATUS_LABELS) as [CategoryStatus, string][];

interface CategoryFilterPanelProps {
  /** Inventory Categories has both fields; Product Categories has no
   * Inventory Type dimension, so that field is simply omitted. */
  showInventoryType: boolean;
  initialFilters: CategoryFilterState;
  onApply: (filters: CategoryFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

export default function CategoryFilterPanel({
  showInventoryType,
  initialFilters,
  onApply,
  onReset,
  onClose,
}: CategoryFilterPanelProps) {
  const [draft, setDraft] = useState<CategoryFilterState>(initialFilters);

  function toggleStatus(status: CategoryStatus) {
    setDraft((prev) => ({
      ...prev,
      status: prev.status.includes(status)
        ? prev.status.filter((s) => s !== status)
        : [...prev.status, status],
    }));
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-80 max-h-[70vh] overflow-y-auto bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-parang-text">Filters</h3>
        <button type="button" onClick={onClose} className="text-xs text-parang-subtle hover:text-parang-text">
          Close
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Status</p>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => toggleStatus(value)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.status.includes(value)
                    ? "bg-accent-primary text-white border-accent-primary"
                    : "border-parang-outline text-parang-neutral hover:bg-gray-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {showInventoryType && (
          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">Inventory Type</span>
            <input
              type="text"
              value={draft.inventoryType}
              onChange={(e) => setDraft((prev) => ({ ...prev, inventoryType: e.target.value }))}
              placeholder="e.g. Raw Materials"
              className="input"
            />
          </label>
        )}
      </div>

      <div className="flex justify-between items-center gap-3 pt-5 mt-5 border-t border-parang-divider">
        <button
          type="button"
          onClick={onReset}
          className="text-sm font-medium text-parang-subtle hover:text-status-low"
        >
          Reset all
        </button>
        <button
          type="button"
          onClick={() => onApply(draft)}
          className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
        >
          Apply Filters
        </button>
      </div>
    </div>
  );
}
