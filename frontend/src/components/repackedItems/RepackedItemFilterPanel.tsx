import { useState } from "react";
import {
  RepackedItemFilterOptions,
  RepackedItemFilterState,
  RepackedItemStatus,
} from "../../types/repackedItem";
import { CATEGORY_STATUS_LABELS } from "../../types/category";

const STATUS_OPTIONS = Object.entries(CATEGORY_STATUS_LABELS) as [RepackedItemStatus, string][];

interface RepackedItemFilterPanelProps {
  options: RepackedItemFilterOptions;
  initialFilters: RepackedItemFilterState;
  onApply: (filters: RepackedItemFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

/**
 * Filters over exactly what the Add Repacked Items modal collects:
 * Status (its own field) plus Source Stock Item and the Inventory
 * Type/Category that come live off it. Option lists come from
 * GET /api/repacked-items/filter-options, so they only ever offer
 * values some existing repacked item actually has.
 */
export default function RepackedItemFilterPanel({
  options,
  initialFilters,
  onApply,
  onReset,
  onClose,
}: RepackedItemFilterPanelProps) {
  const [draft, setDraft] = useState<RepackedItemFilterState>(initialFilters);

  function toggleStatus(status: RepackedItemStatus) {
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
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-parang-subtle hover:text-parang-text"
        >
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

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">
            Source Stock Item
          </span>
          <select
            value={draft.sourceIngredientId}
            onChange={(e) => setDraft((prev) => ({ ...prev, sourceIngredientId: e.target.value }))}
            className="input"
          >
            <option value="">All Source Items</option>
            {options.sourceItems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">Inventory Type</span>
          <select
            value={draft.inventoryType}
            onChange={(e) => setDraft((prev) => ({ ...prev, inventoryType: e.target.value }))}
            className="input"
          >
            <option value="">All Inventory Types</option>
            {options.inventoryTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">Category</span>
          <select
            value={draft.category}
            onChange={(e) => setDraft((prev) => ({ ...prev, category: e.target.value }))}
            className="input"
          >
            <option value="">All Categories</option>
            {options.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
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
