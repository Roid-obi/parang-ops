import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import {
  InventoryCategoryDetail,
  PrepCategoryDetail,
  ProductCategoryDetail,
} from "../types/category";
import { fetchInventoryCategoryById, fetchProductCategoryById } from "../api/categories";
import { fetchPrepCategoryById } from "../api/prep";
import type { CategoryKind } from "./NewCategoryModal";

type AnyDetail = InventoryCategoryDetail | ProductCategoryDetail | PrepCategoryDetail;

interface CategoryDetailModalProps {
  kind: CategoryKind;
  categoryId: string;
  onClose: () => void;
}

/** Per-tab wiring: what to fetch, what the list is called, and how to
 * turn each row into the label + right-aligned meta the modal renders.
 * One table beats three parallel ternaries. */
const KINDS = {
  inventory: {
    fetch: (id: string) => fetchInventoryCategoryById(id),
    countLabel: "Total Items",
    noun: "Items",
    rowHeader: "Item Name",
    rows: (d: AnyDetail) =>
      (d as InventoryCategoryDetail).items.map((i) => ({
        id: i.id,
        label: i.namaBahan,
        meta: `${i.stok} ${i.satuan}`,
      })),
    total: (d: AnyDetail) => (d as InventoryCategoryDetail).totalItems,
  },
  product: {
    fetch: (id: string) => fetchProductCategoryById(id),
    countLabel: "Total Products",
    noun: "Products",
    rowHeader: "Product Name",
    rows: (d: AnyDetail) =>
      (d as ProductCategoryDetail).products.map((p) => ({
        id: p.id,
        label: p.menuName,
        meta: `Rp ${p.sellingPrice.toLocaleString("id-ID")}`,
      })),
    total: (d: AnyDetail) => (d as ProductCategoryDetail).totalProducts,
  },
  prep: {
    fetch: (id: string) => fetchPrepCategoryById(id),
    countLabel: "Total Items",
    noun: "Items",
    rowHeader: "Prep Item Name",
    rows: (d: AnyDetail) =>
      (d as PrepCategoryDetail).prepItems.map((p) => ({
        id: p.id,
        label: p.name,
        meta: p.baseUnit ? `${p.outputQty} ${p.baseUnit}` : "—",
      })),
    total: (d: AnyDetail) => (d as PrepCategoryDetail).totalItems,
  },
} as const;

/**
 * Read-only "Category" detail modal — per the spec, this never stores
 * or edits anything itself; it's a live view of whatever Stock List
 * items (Inventory Categories) or Products (Product Categories)
 * already point at this category. The full item/product list is
 * fetched once on open and filtered client-side by the search box —
 * simpler than round-tripping on every keystroke, and fine at this
 * app's scale (same call this modal's own backend query already
 * makes in one shot).
 */
export default function CategoryDetailModal({ kind, categoryId, onClose }: CategoryDetailModalProps) {
  const config = KINDS[kind];
  const [detail, setDetail] = useState<AnyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setLoading(true);
    KINDS[kind]
      .fetch(categoryId)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load category"))
      .finally(() => setLoading(false));
  }, [kind, categoryId]);

  const rows =
    detail == null
      ? []
      : config.rows(detail).filter((r) => r.label.toLowerCase().includes(search.toLowerCase()));

  const totalCount = detail == null ? 0 : config.total(detail);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-parang-text">Category</h2>
            {kind === "inventory" && detail && (
              <span className="text-[10px] font-bold tracking-wide uppercase px-2.5 py-1 rounded-full bg-accent-primary/10 text-accent-primary">
                {(detail as InventoryCategoryDetail).inventoryType}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <p className="px-4 sm:px-6 py-8 text-sm text-parang-subtle">Loading category...</p>
        ) : error ? (
          <p className="px-4 sm:px-6 py-8 text-sm text-status-low">{error}</p>
        ) : detail ? (
          <>
            <div className="grid grid-cols-2 gap-4 bg-gray-50 px-4 sm:px-6 py-4 shrink-0">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
                  Description
                </p>
                <p className="text-sm text-parang-text">{detail.description || "—"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
                  {config.countLabel}
                </p>
                <p className="text-sm font-semibold text-parang-text">
                  {totalCount} {config.noun}
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-6 pt-4 shrink-0">
              <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline bg-white">
                <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full text-sm outline-none bg-transparent"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3 overflow-y-auto flex-1">
              <div className="rounded-lg border border-parang-outline/30 overflow-hidden">
                <div className="bg-gray-50 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-parang-subtle">
                  {config.rowHeader}
                </div>
                {rows.length === 0 ? (
                  <p className="px-3.5 py-4 text-sm text-parang-subtle">No matching items.</p>
                ) : (
                  rows.map((row, idx) => (
                    <div
                      key={row.id}
                      className={`flex items-center justify-between px-3.5 py-3 text-sm text-parang-text ${
                        idx > 0 ? "border-t border-parang-divider" : ""
                      }`}
                    >
                      <span>{row.label}</span>
                      <span className="font-mono text-xs text-parang-subtle">{row.meta}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
