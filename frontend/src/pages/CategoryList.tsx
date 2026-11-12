import { useCallback, useEffect, useState } from "react";
import { Search, SlidersHorizontal, Plus, ChevronLeft, ChevronRight, Pencil, Trash2, RotateCcw } from "lucide-react";
import TopBar, { TopBarPortal } from "../components/TopBar";
import ExportMenu from "../components/ExportMenu";
import CategoryFilterPanel from "../components/CategoryFilterPanel";
import NewCategoryModal from "../components/NewCategoryModal";
import CategoryDetailModal from "../components/CategoryDetailModal";
import ResetConfirmModal from "../components/ResetConfirmModal";
import {
  deleteInventoryCategory,
  deleteProductCategory,
  fetchAllInventoryCategories,
  fetchAllProductCategories,
  fetchInventoryCategories,
  fetchProductCategories,
  resetCategoryListData,
} from "../api/categories";
import {
  deletePrepCategory,
  fetchAllPrepCategories,
  fetchPrepCategories,
} from "../api/prep";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  CategoryStatus,
  EMPTY_CATEGORY_FILTERS,
  CategoryFilterState,
  InventoryCategory,
  PrepCategory,
  ProductCategory,
} from "../types/category";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const PAGE_SIZE = 20;

/** Height budget for a table's own scrollport: the viewport minus the
 * sticky PageHeader, <main>'s padding, and the pagination row beneath.
 * ponytail: a fixed subtraction, not a measured one — if the header
 * ever grows a second toolbar row, swap this for a flex-column page
 * shell that hands the table the leftover height. */
const TABLE_MAX_H = "max-h-[calc(100vh-19rem)]";

type CategoryTab = "inventory-categories" | "product-categories" | "prep-categories";

const TAB_LABELS: Record<CategoryTab, string> = {
  "inventory-categories": "Inventory Categories",
  "product-categories": "Product Categories",
  "prep-categories": "Prep Categories",
};

function countActiveFilters(filters: CategoryFilterState) {
  let count = 0;
  if (filters.inventoryType) count++;
  if (filters.status.length) count++;
  return count;
}

const INVENTORY_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Inventory Type", key: "inventoryType" },
  { header: "Category Name", key: "name" },
  { header: "Description", key: "description" },
  { header: "Total Items", key: "totalItems" },
  { header: "Status", key: "status" },
];

const PRODUCT_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Category Name", key: "name" },
  { header: "Description", key: "description" },
  { header: "Total Products", key: "totalProducts" },
  { header: "Status", key: "status" },
];

interface CategoryListPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * "Category List" — Master Data's own two-tab page shell, mirroring
 * the Database page's DatabaseHeader pattern (breadcrumb, title +
 * actions, tab bar) but as its own component since Category List
 * isn't one of the three Database leaves (see types/navigation.ts).
 */
export default function CategoryListPage({ onNavigateTab }: CategoryListPageProps) {
  const [tab, setTab] = useState<CategoryTab>("inventory-categories");
  // Portal targets for whichever tab is active's own existing search
  // box / filter button+panel — see TopBar.tsx's own comment. Purely
  // DOM-location plumbing; the search/filter STATE stays inside
  // InventoryCategoriesTab/ProductCategoriesTab exactly as before.
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const [filterSlot, setFilterSlot] = useState<HTMLDivElement | null>(null);
  // Same portal technique as search/filter, for Export + New Item —
  // per an explicit follow-up request, those need to sit in the title
  // row (horizontally aligned with "Category List") instead of their
  // own row below the tab bar. State/handlers are still 100% owned by
  // whichever tab is active; only the DOM location moves.
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  // Reset lives at THIS level, not portaled — unlike Export/New Item,
  // it isn't tab-specific: Category List is one menu with two tabs, so
  // one Reset button wipes both Inventory and Product Categories
  // regardless of which tab happens to be open (see
  // resetCategoryListData's own comment in the controller).
  const [resetModalOpen, setResetModalOpen] = useState(false);

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <TopBar
          breadcrumb={
            <>
              Main <span className="mx-1">›</span> Master Data
            </>
          }
          onSearchSlot={setSearchSlot}
          onFilterSlot={setFilterSlot}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Category List</h1>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
            <div className="flex items-center gap-3" ref={setActionsSlot} />
          </div>
        </div>

        {/* One rule, sitting directly under the tab buttons — the
            active tab's own underline overlaps it. Each tab's table
            below has no divider of its own. */}
        <div className="flex items-center gap-6 border-b border-parang-divider mb-6">
          {(Object.keys(TAB_LABELS) as CategoryTab[]).map((key) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`pb-3 text-sm font-semibold ${
                tab === key
                  ? "text-parang-text border-b-2 border-accent-primary"
                  : "font-medium text-parang-subtle hover:text-parang-text"
              }`}
            >
              {TAB_LABELS[key]}
            </button>
          ))}
        </div>

        {tab === "inventory-categories" ? (
          <InventoryCategoriesTab
            searchSlot={searchSlot}
            filterSlot={filterSlot}
            actionsSlot={actionsSlot}
          />
        ) : (
          <SimpleCategoriesTab
            // Remount on tab switch so search/filter/page state doesn't
            // leak from Product Categories into Prep Categories.
            key={tab}
            kind={tab === "prep-categories" ? "prep" : "product"}
            searchSlot={searchSlot}
            filterSlot={filterSlot}
            actionsSlot={actionsSlot}
          />
        )}
      </main>

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Category List"
          confirmationPhrase="confirm reset category list"
          warningText="This permanently deletes every Inventory, Product, and Prep Category. Stock List items and Products themselves are kept — they just lose their category tag. Prep Categories still used by a Prep Item are kept too. This can't be undone."
          onConfirm={resetCategoryListData}
          onClose={() => setResetModalOpen(false)}
          onReset={() => window.location.reload()}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Inventory Categories                                                 */
/* ------------------------------------------------------------------ */

function InventoryCategoriesTab({
  searchSlot,
  filterSlot,
  actionsSlot,
}: {
  searchSlot: HTMLDivElement | null;
  filterSlot: HTMLDivElement | null;
  actionsSlot: HTMLDivElement | null;
}) {
  const [items, setItems] = useState<InventoryCategory[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<CategoryFilterState>(EMPTY_CATEGORY_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryCategory | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchInventoryCategories(debouncedSearch, page, PAGE_SIZE, filters);
      setItems(data.items);
      setTotalPages(data.pagination.totalPages || 1);
      setTotal(data.pagination.total);
    } catch (err) {
      console.error("Failed to load inventory categories:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  function applyFilters(next: CategoryFilterState) {
    setFilters(next);
    setFilterPanelOpen(false);
    setPage(1);
  }

  function resetFilters() {
    setFilters(EMPTY_CATEGORY_FILTERS);
    setFilterPanelOpen(false);
    setPage(1);
  }

  async function handleDelete(category: InventoryCategory) {
    if (!confirm(`Delete "${category.name}"? This can't be undone.`)) return;
    try {
      await deleteInventoryCategory(category.id);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete category.");
    }
  }

  async function handleExportExcel() {
    const all = await fetchAllInventoryCategories(search, filters);
    exportToExcel(
      "inventory-categories",
      "Inventory Categories",
      INVENTORY_EXPORT_COLUMNS,
      all.map((c) => ({ ...c, description: c.description || "—" }))
    );
  }

  async function handleExportPdf() {
    const all = await fetchAllInventoryCategories(search, filters);
    exportToPdf(
      "inventory-categories",
      "Inventory Categories",
      INVENTORY_EXPORT_COLUMNS,
      all.map((c) => ({ ...c, description: c.description || "—" }))
    );
  }

  return (
    <>
      <TopBarPortal slot={searchSlot}>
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
      </TopBarPortal>

      <TopBarPortal slot={filterSlot}>
        <button
          type="button"
          onClick={() => setFilterPanelOpen((v) => !v)}
          className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
        >
          <SlidersHorizontal className="w-4 h-4" />
          Filter
          {countActiveFilters(filters) > 0 && (
            <span className="w-5 h-5 flex items-center justify-center rounded-full bg-accent-primary text-white text-[10px] font-bold">
              {countActiveFilters(filters)}
            </span>
          )}
        </button>
        {filterPanelOpen && (
          <CategoryFilterPanel
            showInventoryType
            initialFilters={filters}
            onApply={applyFilters}
            onReset={resetFilters}
            onClose={() => setFilterPanelOpen(false)}
          />
        )}
      </TopBarPortal>

      <TopBarPortal slot={actionsSlot}>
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
      </TopBarPortal>

      {/* No divider above the table on any of the three tabs — the tab
          bar's own active underline is the only rule here now. */}
      {loading && items.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading categories...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-parang-subtle">No categories found.</p>
      ) : (
        /* The table gets its OWN vertical scrollport so the column
           headers can stick to it. Sticking them to the page instead
           doesn't work: this wrapper is a scroll container (it clips
           for the rounded corners), so `top-0` resolves against the
           wrapper, not the viewport, and the header would scroll away
           with the rows. */
        <div className={`bg-white rounded-lg border border-parang-outline/30 overflow-auto ${TABLE_MAX_H}`}>
          <table className="w-full text-sm min-w-[720px] lg:min-w-0">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                <th className="px-6 py-3 font-semibold bg-gray-50">Inventory Type</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Category Name</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Description</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Total Items</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Status</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setViewingId(c.id)}
                  className="border-t border-parang-divider hover:bg-gray-50 cursor-pointer"
                >
                  <td className="px-6 py-5 align-top text-parang-text whitespace-nowrap">{c.inventoryType}</td>
                  <td className="px-6 py-5 align-top font-semibold text-parang-text whitespace-nowrap">
                    {c.name}
                  </td>
                  <td className="px-6 py-5 align-top text-parang-subtle max-w-sm">{c.description || "—"}</td>
                  <td className="px-6 py-5 align-top text-parang-text whitespace-nowrap">{c.totalItems}</td>
                  <td className="px-6 py-5 align-top">
                    <CategoryStatusPill status={c.status} />
                  </td>
                  <td className="px-6 py-5 align-top">
                    <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setEditing(c);
                          setModalOpen(true);
                        }}
                        className="text-accent-primary hover:opacity-70"
                        aria-label="Edit"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
                        className="text-status-error hover:opacity-70"
                        aria-label="Delete"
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
      )}

      <Pagination page={page} totalPages={totalPages} shown={items.length} total={total} onPage={setPage} />

      {viewingId && (
        <CategoryDetailModal kind="inventory" categoryId={viewingId} onClose={() => setViewingId(null)} />
      )}
      {modalOpen && (
        <NewCategoryModal
          kind="inventory"
          category={editing ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={load}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Product Categories + Prep Categories                                 */
/* ------------------------------------------------------------------ */
/* One component for both: they're the same table (Category Name,
   Description, Total Items, Status, Action) over the same shape, with
   no Inventory Type dimension — only the resource behind them differs.
   Everything that varies lives in SIMPLE_KINDS below. */

const SIMPLE_KINDS = {
  product: {
    exportSlug: "product-categories",
    exportTitle: "Product Categories",
    fetchPage: fetchProductCategories,
    fetchAll: fetchAllProductCategories,
    remove: deleteProductCategory,
    count: (c: ProductCategory | PrepCategory) => (c as ProductCategory).totalProducts,
  },
  prep: {
    exportSlug: "prep-categories",
    exportTitle: "Prep Categories",
    fetchPage: fetchPrepCategories,
    fetchAll: fetchAllPrepCategories,
    remove: deletePrepCategory,
    count: (c: ProductCategory | PrepCategory) => (c as PrepCategory).totalItems,
  },
} as const;

function SimpleCategoriesTab({
  kind,
  searchSlot,
  filterSlot,
  actionsSlot,
}: {
  kind: "product" | "prep";
  searchSlot: HTMLDivElement | null;
  filterSlot: HTMLDivElement | null;
  actionsSlot: HTMLDivElement | null;
}) {
  const config = SIMPLE_KINDS[kind];
  const [items, setItems] = useState<(ProductCategory | PrepCategory)[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<CategoryStatus[]>([]);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductCategory | PrepCategory | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await config.fetchPage(debouncedSearch, page, PAGE_SIZE, statusFilter);
      setItems(data.items);
      setTotalPages(data.pagination.totalPages || 1);
      setTotal(data.pagination.total);
    } catch (err) {
      console.error(`Failed to load ${kind} categories:`, err);
    } finally {
      setLoading(false);
    }
  }, [config, kind, debouncedSearch, page, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  async function handleDelete(category: ProductCategory | PrepCategory) {
    if (!confirm(`Delete "${category.name}"? This can't be undone.`)) return;
    try {
      await config.remove(category.id);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete category.");
    }
  }

  async function exportRows() {
    const all = await config.fetchAll(search, statusFilter);
    return all.map((c) => ({
      ...c,
      description: c.description || "—",
      totalProducts: config.count(c),
    }));
  }

  async function handleExportExcel() {
    exportToExcel(config.exportSlug, config.exportTitle, PRODUCT_EXPORT_COLUMNS, await exportRows());
  }

  async function handleExportPdf() {
    exportToPdf(config.exportSlug, config.exportTitle, PRODUCT_EXPORT_COLUMNS, await exportRows());
  }

  return (
    <>
      <TopBarPortal slot={searchSlot}>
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
      </TopBarPortal>

      <TopBarPortal slot={filterSlot}>
        <button
          type="button"
          onClick={() => setFilterPanelOpen((v) => !v)}
          className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
        >
          <SlidersHorizontal className="w-4 h-4" />
          Filter
          {statusFilter.length > 0 && (
            <span className="w-5 h-5 flex items-center justify-center rounded-full bg-accent-primary text-white text-[10px] font-bold">
              {statusFilter.length}
            </span>
          )}
        </button>
        {filterPanelOpen && (
          <CategoryFilterPanel
            showInventoryType={false}
            initialFilters={{ inventoryType: "", status: statusFilter }}
            onApply={(next) => {
              setStatusFilter(next.status);
              setFilterPanelOpen(false);
              setPage(1);
            }}
            onReset={() => {
              setStatusFilter([]);
              setFilterPanelOpen(false);
              setPage(1);
            }}
            onClose={() => setFilterPanelOpen(false)}
          />
        )}
      </TopBarPortal>

      <TopBarPortal slot={actionsSlot}>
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
      </TopBarPortal>

      {/* No divider above the table on any of the three tabs — the tab
          bar's own active underline is the only rule here now. */}
      {loading && items.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading categories...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-parang-subtle">No categories found.</p>
      ) : (
        <div className={`bg-white rounded-lg border border-parang-outline/30 overflow-auto ${TABLE_MAX_H}`}>
          <table className="w-full text-sm min-w-[720px] lg:min-w-0">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                <th className="px-6 py-3 font-semibold bg-gray-50">Category Name</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Description</th>
                {/* Reference screenshot labels this column "Total Items"
                    on both tabs (not "Total Products" as the original
                    written spec said) — matched here for visual
                    fidelity; the underlying field is still
                    `totalProducts` (a live count of Menu rows). */}
                <th className="px-6 py-3 font-semibold bg-gray-50">Total Items</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Status</th>
                <th className="px-6 py-3 font-semibold bg-gray-50">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setViewingId(c.id)}
                  className="border-t border-parang-divider hover:bg-gray-50 cursor-pointer"
                >
                  <td className="px-6 py-5 align-top font-semibold text-parang-text whitespace-nowrap">
                    {c.name}
                  </td>
                  <td className="px-6 py-5 align-top text-parang-subtle max-w-sm">
                    {c.description || "—"}
                  </td>
                  <td className="px-6 py-5 align-top text-parang-text whitespace-nowrap">
                    {config.count(c)}
                  </td>
                  <td className="px-6 py-5 align-top">
                    <CategoryStatusPill status={c.status} />
                  </td>
                  <td className="px-6 py-5 align-top">
                    <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setEditing(c);
                          setModalOpen(true);
                        }}
                        className="text-accent-primary hover:opacity-70"
                        aria-label="Edit"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
                        className="text-status-error hover:opacity-70"
                        aria-label="Delete"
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
      )}

      <Pagination page={page} totalPages={totalPages} shown={items.length} total={total} onPage={setPage} />

      {viewingId && (
        <CategoryDetailModal kind={kind} categoryId={viewingId} onClose={() => setViewingId(null)} />
      )}
      {modalOpen && (
        <NewCategoryModal
          kind={kind}
          category={editing ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={load}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                          */
/* ------------------------------------------------------------------ */

function CategoryStatusPill({ status }: { status: CategoryStatus }) {
  return (
    <span
      className={`text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full uppercase ${
        status === "ACTIVE" ? "bg-status-instockBg text-status-instock" : "bg-gray-100 text-parang-subtle"
      }`}
    >
      {status === "ACTIVE" ? "Active" : "Inactive"}
    </span>
  );
}

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  shown: number;
  total: number;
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
