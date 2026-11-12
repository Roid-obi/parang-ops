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
import NewRepackedItemModal from "../components/repackedItems/NewRepackedItemModal";
import RepackedItemDetailsModal from "../components/repackedItems/RepackedItemDetailsModal";
import RepackedItemFilterPanel from "../components/repackedItems/RepackedItemFilterPanel";
import RepackedItemStatusBadge from "../components/repackedItems/RepackedItemStatusBadge";
import {
  deleteRepackedItem,
  fetchAllRepackedItems,
  fetchRepackedItemFilterOptions,
  fetchRepackedItems,
  resetRepackedItems,
} from "../api/repackedItems";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  EMPTY_REPACKED_ITEM_FILTERS,
  RepackedItem,
  RepackedItemFilterOptions,
  RepackedItemFilterState,
} from "../types/repackedItem";
import { DatabaseTab } from "../types/navigation";
import { formatUnitCost } from "../utils/formatCost";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const PAGE_SIZE = 20;

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Repacked Item", key: "name" },
  { header: "Source Item", key: "sourceItemName" },
  { header: "Inventory Type", key: "inventoryType" },
  { header: "Category", key: "category" },
  { header: "Pack Size", key: "packSize" },
  { header: "Ref. Cost/Unit (IDR)", key: "referenceCost" },
  { header: "Current Cost/Unit (IDR)", key: "currentCost" },
  { header: "Status", key: "status" },
  { header: "Repacking Runs", key: "totalRuns" },
];

function toExportRow(item: RepackedItem) {
  return {
    name: item.name,
    sourceItemName: item.sourceItemName,
    inventoryType: item.inventoryType || "—",
    category: item.category || "—",
    packSize: `${item.packSize} ${item.baseUnit}`,
    referenceCost: formatUnitCost(item.referenceCostPerUnit),
    currentCost: item.currentCostPerUnit ? formatUnitCost(item.currentCostPerUnit) : "—",
    status: item.status === "ACTIVE" ? "Active" : "Inactive",
    totalRuns: item.totalRuns,
  };
}

function countActiveFilters(filters: RepackedItemFilterState) {
  let count = 0;
  if (filters.status.length) count++;
  if (filters.sourceIngredientId) count++;
  if (filters.inventoryType) count++;
  if (filters.category) count++;
  return count;
}

interface RepackedItemsPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Master Data › Repacked Items — the master list of repack
 * DEFINITIONS ("Coffee Beans (200 g)"), each pointing at one Stock
 * List item and a fixed pack size.
 *
 * Deliberately separate from Inventory › Repacked Stock, which records
 * actual repacking RUNS against these definitions. That split is what
 * gives a repack a stable identity across runs, and therefore a
 * per-item Repacking History (see the details modal) — previously
 * every run re-typed its own name, source and size, so there was
 * nothing to hang a history off.
 */
export default function RepackedItemsPage({ onNavigateTab }: RepackedItemsPageProps) {
  const [items, setItems] = useState<RepackedItem[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<RepackedItemFilterState>(EMPTY_REPACKED_ITEM_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterOptions, setFilterOptions] = useState<RepackedItemFilterOptions>({
    inventoryTypes: [],
    categories: [],
    sourceItems: [],
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RepackedItem | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchRepackedItems(debouncedSearch, page, PAGE_SIZE, filters);
      setItems(data.items);
      setTotalPages(data.pagination.totalPages || 1);
    } catch (err) {
      console.error("Failed to load repacked items:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  // Refetched alongside the list rather than once on mount — adding or
  // deleting an item changes which types/categories/sources are still
  // in use, so a mount-only fetch would go stale after the first save.
  useEffect(() => {
    fetchRepackedItemFilterOptions()
      .then(setFilterOptions)
      .catch((err) => console.error("Failed to load filter options:", err));
  }, [items]);

  function applyFilters(next: RepackedItemFilterState) {
    setFilters(next);
    setPage(1);
    setFilterPanelOpen(false);
  }

  function resetFilters() {
    setFilters(EMPTY_REPACKED_ITEM_FILTERS);
    setPage(1);
    setFilterPanelOpen(false);
  }

  function openCreateModal() {
    setEditingItem(null);
    setModalOpen(true);
  }

  function openEditModal(item: RepackedItem) {
    setViewingId(null);
    setEditingItem(item);
    setModalOpen(true);
  }

  async function handleDelete(item: RepackedItem) {
    if (!window.confirm(`Delete "${item.name}"? This can't be undone.`)) return;
    try {
      await deleteRepackedItem(item.id);
      load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete repacked item.");
    }
  }

  async function handleExportExcel() {
    const all = await fetchAllRepackedItems(search, filters);
    exportToExcel("repacked-items", "Repacked Items", EXPORT_COLUMNS, all.map(toExportRow));
  }

  async function handleExportPdf() {
    const all = await fetchAllRepackedItems(search, filters);
    exportToPdf("repacked-items", "Repacked Items — Export", EXPORT_COLUMNS, all.map(toExportRow));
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
                  <RepackedItemFilterPanel
                    options={filterOptions}
                    initialFilters={filters}
                    onApply={applyFilters}
                    onReset={resetFilters}
                    onClose={() => setFilterPanelOpen(false)}
                  />
                )}
              </div>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Repacked Items</h1>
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
                onClick={openCreateModal}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Item
              </button>
            </div>
          </div>
        </PageHeader>

        {loading && items.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading repacked items...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-parang-subtle">
            No repacked items yet — use "New Item" to define your first pack.
          </p>
        ) : (
          <div className="bg-white rounded-lg border border-parang-outline/30 overflow-hidden overflow-x-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px] lg:min-w-0">
              <thead>
                <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                  <th className="px-6 py-3 font-semibold">Repacked Item</th>
                  <th className="px-6 py-3 font-semibold">Source Item</th>
                  <th className="px-6 py-3 font-semibold">Pack Size</th>
                  <th className="px-6 py-3 font-semibold">Ref. Cost/Unit</th>
                  <th className="px-6 py-3 font-semibold">Current Cost/Unit</th>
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
                    <td className="px-6 py-4 font-semibold text-parang-text whitespace-nowrap">
                      {item.name}
                    </td>
                    <td className="px-6 py-4 text-parang-text whitespace-nowrap">
                      {item.isBlend
                        ? item.ingredients.map((line) => (
                            <div key={line.rawIngredientId}>
                              {line.name}{" "}
                              <span className="font-mono text-xs text-parang-subtle">
                                {line.quantity} {line.unit}
                              </span>
                            </div>
                          ))
                        : item.sourceItemName}
                    </td>
                    <td className="px-6 py-4 font-mono text-parang-text whitespace-nowrap">
                      {item.packSize} {item.baseUnit}
                    </td>
                    {/* Level 2 — derived from the source stock item, read-only. */}
                    <td
                      className="px-6 py-4 font-mono text-parang-text whitespace-nowrap"
                      title="Planned cost of one pack, from the source item's reference price."
                    >
                      Rp {formatUnitCost(item.referenceCostPerUnit)}
                    </td>
                    <td
                      className="px-6 py-4 font-mono text-parang-text whitespace-nowrap"
                      title="Actual cost of one pack, from the source item's purchase history."
                    >
                      {item.currentCostPerUnit ? `Rp ${formatUnitCost(item.currentCostPerUnit)}` : "—"}
                    </td>
                    <td className="px-6 py-4">
                      <RepackedItemStatusBadge status={item.status} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => openEditModal(item)}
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
        <RepackedItemDetailsModal
          repackedItemId={viewingId}
          onClose={() => setViewingId(null)}
          onEdit={() => {
            const item = items.find((i) => i.id === viewingId);
            if (item) openEditModal(item);
          }}
          onViewSourceItem={() => onNavigateTab("stock-list")}
        />
      )}

      {modalOpen && (
        <NewRepackedItemModal
          repackedItem={editingItem ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={load}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Repacked Items"
          confirmationPhrase="confirm reset repacked items"
          warningText="This permanently deletes every repacked item definition. Definitions that already have repacking history on Repacked Stock are kept automatically. This can't be undone."
          onConfirm={resetRepackedItems}
          onClose={() => setResetModalOpen(false)}
          onReset={load}
        />
      )}
    </>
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
