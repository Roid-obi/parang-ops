import { useState } from "react";
import { FilterState, StockStatus } from "../types/ingredient";

const STATUS_OPTIONS: { value: StockStatus; label: string }[] = [
  { value: "IN_STOCK", label: "In Stock" },
  { value: "LOW_STOCK", label: "Low Stock" },
  { value: "EXPIRED", label: "Expired" },
];

interface FilterPanelProps {
  initialFilters: FilterState;
  onApply: (filters: FilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

/**
 * Filter fields intentionally mirror the New Ingredient form — brand,
 * category/type, purchased by, price range, purchase date range, and
 * expiry date range — plus a stock-status filter, since that's the
 * one field users actually search by that isn't a raw form input.
 */
export default function FilterPanel({
  initialFilters,
  onApply,
  onReset,
  onClose,
}: FilterPanelProps) {
  const [draft, setDraft] = useState<FilterState>(initialFilters);

  function update<K extends keyof FilterState>(key: K, value: FilterState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function toggleStatus(status: StockStatus) {
    setDraft((prev) => ({
      ...prev,
      status: prev.status.includes(status)
        ? prev.status.filter((s) => s !== status)
        : [...prev.status, status],
    }));
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-[380px] bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5 max-h-[70vh] overflow-y-auto">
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
        {/* Status */}
        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Status</p>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleStatus(opt.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.status.includes(opt.value)
                    ? "bg-accent-primary text-white border-accent-primary"
                    : "border-parang-outline text-parang-neutral hover:bg-gray-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Brand */}
        <FilterField label="Brand">
          <input
            type="text"
            value={draft.brand}
            onChange={(e) => update("brand", e.target.value)}
            placeholder="e.g. Toraja Coffee Co."
            className="input"
          />
        </FilterField>

        {/* Category */}
        <FilterField label="Category">
          <input
            type="text"
            value={draft.stockCategory}
            onChange={(e) => update("stockCategory", e.target.value)}
            placeholder="e.g. Coffee, Dairy"
            className="input"
          />
        </FilterField>

        {/* Sub-Category */}
        <FilterField label="Sub-Category">
          <input
            type="text"
            value={draft.subKategori}
            onChange={(e) => update("subKategori", e.target.value)}
            placeholder="e.g. Sweetener"
            className="input"
          />
        </FilterField>

        {/* Purchased By */}
        <FilterField label="Purchased By">
          <input
            type="text"
            value={draft.dibeliOleh}
            onChange={(e) => update("dibeliOleh", e.target.value)}
            placeholder="Staff name"
            className="input"
          />
        </FilterField>

        {/* Price range */}
        <FilterField label="Price Range (Rp per Unit)">
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={draft.minHarga}
              onChange={(e) => update("minHarga", e.target.value)}
              placeholder="Min"
              className="input"
            />
            <span className="text-parang-subtle text-sm">—</span>
            <input
              type="number"
              value={draft.maxHarga}
              onChange={(e) => update("maxHarga", e.target.value)}
              placeholder="Max"
              className="input"
            />
          </div>
        </FilterField>

        {/* Date purchased range */}
        <FilterField label="Date Purchased">
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={draft.tanggalBeliFrom}
              onChange={(e) => update("tanggalBeliFrom", e.target.value)}
              className="input"
            />
            <span className="text-parang-subtle text-sm">—</span>
            <input
              type="date"
              value={draft.tanggalBeliTo}
              onChange={(e) => update("tanggalBeliTo", e.target.value)}
              className="input"
            />
          </div>
        </FilterField>

        {/* Expiry date range */}
        <FilterField label="Expiry Date">
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={draft.tanggalExpiredFrom}
              onChange={(e) => update("tanggalExpiredFrom", e.target.value)}
              className="input"
            />
            <span className="text-parang-subtle text-sm">—</span>
            <input
              type="date"
              value={draft.tanggalExpiredTo}
              onChange={(e) => update("tanggalExpiredTo", e.target.value)}
              className="input"
            />
          </div>
        </FilterField>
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

function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-parang-text mb-1.5">
        {label}
      </span>
      {children}
    </label>
  );
}
