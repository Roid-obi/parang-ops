import { useCallback, useEffect, useState } from "react";
import {
  Search,
  SlidersHorizontal,
  Plus,
  RotateCcw,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import ExportMenu from "../components/ExportMenu";
import ResetConfirmModal from "../components/ResetConfirmModal";
import NewPrepItemModal from "../components/prepItems/NewPrepItemModal";
import PrepItemDetailsModal from "../components/prepItems/PrepItemDetailsModal";
import RepackedItemStatusBadge from "../components/repackedItems/RepackedItemStatusBadge";
import { CATEGORY_STATUS_LABELS, CategoryStatus } from "../types/category";
import {
  deletePrepItem,
  fetchAllPrepItems,
  fetchPrepItemFilterOptions,
  fetchPrepItems,
  resetPrepItems,
} from "../api/prep";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  EMPTY_PREP_ITEM_FILTERS,
  PrepItem,
  PrepItemFilterOptions,
  PrepItemFilterState,
} from "../types/prepItem";
import { DatabaseTab } from "../types/navigation";
import { formatUnitCost } from "../utils/formatCost";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const PAGE_SIZE = 20;

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Prep Category", key: "prepCategoryName" },
  { header: "Prep Item", key: "name" },
  { header: "Source Item", key: "sourceItems" },
  { header: "Qty", key: "qty" },
  { header: "Ref. Cost (IDR)", key: "referenceCost" },
  { header: "Current Cost (IDR)", key: "currentCost" },
  { header: "Cost/Base Unit (IDR)", key: "costPerBaseUnit" },
  { header: "Status", key: "status" },
];

function toExportRow(item: PrepItem) {
  return {
    prepCategoryName: item.prepCategoryName || "—",
    name: item.name,
    sourceItems: item.ingredients.map((i) => i.name).join(", ") || "—",
    qty: item.baseUnit ? `${item.outputQty} ${item.baseUnit}` : "—",
    referenceCost: formatUnitCost(item.referenceCost),
    currentCost: item.currentCost ? formatUnitCost(item.currentCost) : "—",
    costPerBaseUnit: item.costPerBaseUnit ? formatUnitCost(item.costPerBaseUnit) : "—",
    status: item.status === "ACTIVE" ? "Active" : "Inactive",
  };
}

function countActiveFilters(f: PrepItemFilterState) {
  return [f.status.length > 0, Boolean(f.prepCategoryId), Boolean(f.repackedItemId)].filter(Boolean)
    .length;
}

interface PrepItemsPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Master Data › Prep Items — the master list of prep RECIPES, each
 * pointing at a Prep Category and one or more Repacked Items.
 *
 * Same definition-vs-run split as Repacked Items: an actual batch is
 * recorded on Inventory › Preparation Log and shows up as history on
 * the row's detail modal.
 */
export default function PrepItemsPage({ onNavigateTab }: PrepItemsPageProps) {
  const [items, setItems] = useState<PrepItem[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<PrepItemFilterState>(EMPTY_PREP_ITEM_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterOptions, setFilterOptions] = useState<PrepItemFilterOptions>({
    categories: [],
    repackedItems: [],
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PrepItem | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPrepItems(debouncedSearch, page, PAGE_SIZE, filters);
      setItems(data.items);
      setTotalPages(data.pagination.totalPages || 1);
    } catch (err) {
      console.error("Failed to load prep items:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  // Refetched alongside the list — saving or deleting an item changes
  // which categories/repacked items are still in use.
  useEffect(() => {
    fetchPrepItemFilterOptions()
      .then(setFilterOptions)
      .catch((err) => console.error("Failed to load filter options:", err));
  }, [items]);

  function openEdit(item: PrepItem) {
    setViewingId(null);
    setEditing(item);
    setModalOpen(true);
  }

  async function handleDelete(item: PrepItem) {
    if (!window.confirm(`Delete "${item.name}"? This can't be undone.`)) return;
    try {
      await deletePrepItem(item.id);
      load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete prep item.");
    }
  }

  async function handleExportExcel() {
    const all = await fetchAllPrepItems(search, filters);
    exportToExcel("prep-items", "Preparation Items", EXPORT_COLUMNS, all.map(toExportRow));
  }

  async function handleExportPdf() {
    const all = await fetchAllPrepItems(search, filters);
    exportToPdf("prep-items", "Preparation Items — Export", EXPORT_COLUMNS, all.map(toExportRow));
  }

  const activeFilterCount = countActiveFilters(filters);

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Master Data
              </>
            }
            search={
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search..."
                  className="w-full text-sm outline-none bg-transparent"
                />
              </div>
            }
            filter={
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFilterPanelOpen((v) => !v)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="w-5 h-5 flex items-center justify-center rounded-full bg-accent-primary text-white text-[10px] font-mono">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
                {filterPanelOpen && (
                  <FilterPanel
                    options={filterOptions}
                    initialFilters={filters}
                    onApply={(next) => {
                      setFilters(next);
                      setPage(1);
                      setFilterPanelOpen(false);
                    }}
                    onReset={() => {
                      setFilters(EMPTY_PREP_ITEM_FILTERS);
                      setPage(1);
                      setFilterPanelOpen(false);
                    }}
                    onClose={() => setFilterPanelOpen(false)}
                  />
                )}
              </div>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Preparation Items</h1>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800"
              >
                <RotateCcw className="w-4 h-4" />
                Reset
              </button>
              <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} />
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Item
              </button>
            </div>
          </div>
        </PageHeader>

        {loading && items.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading prep items...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-parang-subtle">
            No prep items yet — use "New Item" to define your first prep recipe.
          </p>
        ) : (
          <div className="bg-white rounded-lg border border-parang-outline/30 overflow-hidden overflow-x-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px] lg:min-w-0">
              <thead>
                <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                  <th className="px-6 py-3 font-semibold">Prep Category</th>
                  <th className="px-6 py-3 font-semibold">Prep Items</th>
                  <th className="px-6 py-3 font-semibold">Source Item</th>
                  <th className="px-6 py-3 font-semibold">Qty</th>
                  <th className="px-6 py-3 font-semibold">Ref. Cost</th>
                  <th className="px-6 py-3 font-semibold">Current Cost</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setViewingId(item.id)}
                    className="border-t border-parang-divider hover:bg-gray-50 cursor-pointer"
                  >
                    <td className="px-6 py-4 text-parang-text whitespace-nowrap">
                      {item.prepCategoryName || "—"}
                    </td>
                    <td className="px-6 py-4 font-semibold text-parang-text whitespace-nowrap">
                      {item.name}
                    </td>
                    <td className="px-6 py-4 text-parang-text">
                      {item.ingredients[0]?.name ?? "—"}
                      {item.ingredients.length > 1 && (
                        <span className="text-parang-subtle"> +{item.ingredients.length - 1} more</span>
                      )}
                    </td>
                    <td className="px-6 py-4 font-mono text-parang-text whitespace-nowrap">
                      {item.baseUnit ? `${item.outputQty} ${item.baseUnit}` : "—"}
                    </td>
                    {/* Level 3 — recipe cost per batch, derived from the lines. */}
                    <td className="px-6 py-4 font-mono text-parang-text whitespace-nowrap">
                      Rp {formatUnitCost(item.referenceCost)}
                    </td>
                    <td className="px-6 py-4 font-mono text-parang-text whitespace-nowrap">
                      {item.currentCost ? `Rp ${formatUnitCost(item.currentCost)}` : "—"}
                    </td>
                    <td className="px-6 py-4">
                      <RepackedItemStatusBadge status={item.status} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => openEdit(item)}
                          className="text-accent-primary hover:opacity-70"
                          aria-label={`Edit ${item.name}`}
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item)}
                          className="text-status-error hover:opacity-70"
                          aria-label={`Delete ${item.name}`}
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        <Pagination page={page} totalPages={totalPages} onPage={setPage} />
      </main>

      {viewingId && (
        <PrepItemDetailsModal
          prepItemId={viewingId}
          onClose={() => setViewingId(null)}
          onEdit={() => {
            const item = items.find((i) => i.id === viewingId);
            if (item) openEdit(item);
          }}
        />
      )}

      {modalOpen && (
        <NewPrepItemModal
          prepItem={editing ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={load}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Prep Items"
          confirmationPhrase="confirm reset prep items"
          warningText="This permanently deletes every prep item definition. Items that already have prep log history are kept automatically. Prep Categories are untouched. This can't be undone."
          onConfirm={resetPrepItems}
          onClose={() => setResetModalOpen(false)}
          onReset={load}
        />
      )}
    </>
  );
}

function FilterPanel({
  options,
  initialFilters,
  onApply,
  onReset,
  onClose,
}: {
  options: PrepItemFilterOptions;
  initialFilters: PrepItemFilterState;
  onApply: (f: PrepItemFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialFilters);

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
            {(Object.entries(CATEGORY_STATUS_LABELS) as [CategoryStatus, string][]).map(
              ([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      status: prev.status.includes(value)
                        ? prev.status.filter((s) => s !== value)
                        : [...prev.status, value],
                    }))
                  }
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                    draft.status.includes(value)
                      ? "bg-accent-primary text-white border-accent-primary"
                      : "border-parang-outline text-parang-neutral hover:bg-gray-50"
                  }`}
                >
                  {label}
                </button>
              )
            )}
          </div>
        </div>

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">Prep Category</span>
          <select
            value={draft.prepCategoryId}
            onChange={(e) => setDraft((p) => ({ ...p, prepCategoryId: e.target.value }))}
            className="input"
          >
            <option value="">All Categories</option>
            {options.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">Source Item</span>
          <select
            value={draft.repackedItemId}
            onChange={(e) => setDraft((p) => ({ ...p, repackedItemId: e.target.value }))}
            className="input"
          >
            <option value="">All Source Items</option>
            {options.repackedItems.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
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

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-end mt-8 pt-6 border-t border-parang-divider">
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page === 1}
          className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {Array.from({ length: Math.min(totalPages, 3) }, (_, i) => i + 1).map((p) => (
          <button
            key={p}
            onClick={() => onPage(p)}
            className={`w-9 h-9 rounded-md text-sm font-medium font-mono ${
              p === page
                ? "bg-accent-primary text-white"
                : "border border-parang-outline bg-white text-parang-text hover:bg-gray-50"
            }`}
          >
            {p}
          </button>
        ))}
        {totalPages > 3 && <span className="px-1 text-parang-subtle">...</span>}
        <button
          onClick={() => onPage(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
