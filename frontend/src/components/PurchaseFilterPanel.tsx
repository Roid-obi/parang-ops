import { useEffect, useState } from "react";
import { PurchaseFilterState } from "../types/purchase";
import { fetchAllIngredients, fetchIngredientTaxonomy } from "../api/ingredients";

const STOCK_TIER_OPTIONS: { value: PurchaseFilterState["stockTier"]; label: string }[] = [
  { value: "IN_STOCK", label: "In Stock" },
  { value: "LOW_STOCK", label: "Low Stock" },
  { value: "OUT_OF_STOCK", label: "Out of Stock" },
];

interface PurchaseFilterPanelProps {
  initialFilters: PurchaseFilterState;
  onApply: (filters: PurchaseFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

/**
 * Stock Purchase's own filter set, per spec: Supplier, Item, Category,
 * Type, stock status, and purchase month — distinct from Stock List's
 * FilterPanel. "Type" here is `stockCategory` (the broad Coffee/Dairy/
 * Packaging/etc grouping) and "Category" is `subKategori` (the more
 * specific Espresso/Fresh Milk/etc grouping) — i.e. one level broader
 * than Stock List's own "Category"/"Sub-Category" labels for the same
 * two fields; kept consistent with how Unplanned Purchase's own Type/
 * Category dropdowns are labeled.
 */
export default function PurchaseFilterPanel({
  initialFilters,
  onApply,
  onReset,
  onClose,
}: PurchaseFilterPanelProps) {
  const [draft, setDraft] = useState<PurchaseFilterState>(initialFilters);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [itemNames, setItemNames] = useState<string[]>([]);

  useEffect(() => {
    fetchIngredientTaxonomy()
      .then((tax) => {
        setSuppliers(tax.suppliers);
        setTypes(tax.categories);
        setCategories(tax.subCategories);
      })
      .catch((err) => console.error("Failed to load filter options:", err));
    fetchAllIngredients()
      .then((items) => {
        setItemNames(Array.from(new Set(items.map((i) => i.namaBahan))).sort());
      })
      .catch((err) => console.error("Failed to load item list:", err));
  }, []);

  function update<K extends keyof PurchaseFilterState>(key: K, value: PurchaseFilterState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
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
        <FilterField label="Supplier">
          <select
            value={draft.supplier}
            onChange={(e) => update("supplier", e.target.value)}
            className="input"
          >
            <option value="">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="Item">
          <select
            value={draft.itemName}
            onChange={(e) => update("itemName", e.target.value)}
            className="input"
          >
            <option value="">All Items</option>
            {itemNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="Type">
          <select
            value={draft.stockCategory}
            onChange={(e) => update("stockCategory", e.target.value)}
            className="input"
          >
            <option value="">All Types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="Category">
          <select
            value={draft.subKategori}
            onChange={(e) => update("subKategori", e.target.value)}
            className="input"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FilterField>

        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Status</p>
          <div className="flex flex-wrap gap-2">
            {STOCK_TIER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  update("stockTier", draft.stockTier === opt.value ? "" : opt.value)
                }
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.stockTier === opt.value
                    ? "bg-accent-primary text-white border-accent-primary"
                    : "border-parang-outline text-parang-neutral hover:bg-gray-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FilterField label="Purchase Month">
          <input
            type="month"
            value={draft.month}
            onChange={(e) => update("month", e.target.value)}
            className="input"
          />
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

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-parang-text mb-1.5">{label}</span>
      {children}
    </label>
  );
}
