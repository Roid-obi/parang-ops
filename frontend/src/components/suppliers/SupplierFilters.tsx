import { useState } from "react";
import {
  SupplierFilterOptions,
  SupplierFilterState,
  SupplierStatus,
} from "../../types/supplier";
import { CATEGORY_STATUS_LABELS } from "../../types/category";

const STATUS_OPTIONS = Object.entries(CATEGORY_STATUS_LABELS) as [SupplierStatus, string][];

interface SupplierFiltersProps {
  options: SupplierFilterOptions;
  initialFilters: SupplierFilterState;
  onApply: (filters: SupplierFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

/**
 * Filter dropdown — two groups, per the spec: "Supplier Information"
 * (Status, Contact Person) and "Inventory Filters" (Inventory Type,
 * Inventory Category). The latter two option lists come from
 * GET /api/suppliers/filter-options, which only surfaces
 * types/categories that some linked Stock List item actually has —
 * "retrieved from linked Stock Items", not the full Category List.
 */
export default function SupplierFilters({
  options,
  initialFilters,
  onApply,
  onReset,
  onClose,
}: SupplierFiltersProps) {
  const [draft, setDraft] = useState<SupplierFilterState>(initialFilters);

  function toggleStatus(status: SupplierStatus) {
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

      <p className="text-xs font-bold uppercase tracking-wide text-parang-subtle mb-2">
        Supplier Information
      </p>
      <div className="space-y-4 mb-5">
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
          <span className="block text-sm font-medium text-parang-text mb-1.5">Contact Person</span>
          <select
            value={draft.contactPerson}
            onChange={(e) => setDraft((prev) => ({ ...prev, contactPerson: e.target.value }))}
            className="input"
          >
            <option value="">All Contact Persons</option>
            {options.contactPersons.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-xs font-bold uppercase tracking-wide text-parang-subtle mb-2">
        Inventory Filters
      </p>
      <div className="space-y-4">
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
          <span className="block text-sm font-medium text-parang-text mb-1.5">Inventory Category</span>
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
