import { useEffect, useState, useCallback, useRef } from "react";
import {
  Search,
  SlidersHorizontal,
  Plus,
  Utensils,
  DollarSign,
  Percent,
  TrendingUp,
  RotateCcw,
} from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import MenuCard from "../components/MenuCard";
import NewProductModal from "../components/NewProductModal";
import MenuDetailModal from "../components/MenuDetailModal";
import ExportMenu from "../components/ExportMenu";
import ResetConfirmModal from "../components/ResetConfirmModal";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import { fetchMenus, deleteMenu as deleteMenuApi, resetProductsData } from "../api/menus";
import { Menu, MenuSegment, MENU_SEGMENT_LABELS, MenuSummary } from "../types/menu";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

/** No pagination on Products — the grid shows every product matching
 * the current search/segment at once, so this is just a ceiling high
 * enough that the server never truncates the list. */
const ALL_PRODUCTS_LIMIT = 1000;

const EMPTY_SUMMARY: MenuSummary = {
  totalMenu: 0,
  avgSellingPrice: 0,
  avgCogs: 0,
  avgMargin: 0,
};

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
}

const PRODUCT_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Product Name", key: "menuName" },
  { header: "Category", key: "productCategoryName" },
  { header: "Segment", key: "segment" },
  { header: "Selling Price (IDR)", key: "sellingPrice" },
  { header: "Total COGS (IDR)", key: "totalCogs" },
  { header: "Margin (IDR)", key: "margin" },
  { header: "Cost %", key: "costPercentage" },
];

function toProductExportRow(m: Menu) {
  return {
    menuName: m.menuName,
    productCategoryName: m.productCategoryName || "—",
    segment: MENU_SEGMENT_LABELS[m.segment],
    sellingPrice: m.sellingPrice,
    totalCogs: m.totalCogs,
    margin: m.margin,
    costPercentage: `${m.costPercentage.toFixed(1)}%`,
  };
}

interface ProductsPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * The "Products" page — the current name for what earlier versions of
 * this app called "Recipe Management" (see README's naming history).
 * Same underlying Menu/MenuIngredient model; only the page/nav name
 * changed, plus recipe ingredients now only draw from Repacked Stock
 * and Prep Log outputs (see NewProductModal).
 */
export default function ProductsPage({ onNavigateTab }: ProductsPageProps) {
  const [menus, setMenus] = useState<Menu[]>([]);
  const [summary, setSummary] = useState<MenuSummary>(EMPTY_SUMMARY);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [segment, setSegment] = useState<MenuSegment | "">("");
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null);
  const [viewingMenu, setViewingMenu] = useState<Menu | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const loadMenus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchMenus(debouncedSearch, 1, ALL_PRODUCTS_LIMIT, segment);
      setMenus(data.items);
      setTotal(data.pagination.total);
      setSummary(data.summary);
    } catch (err) {
      console.error("Failed to load products:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, segment]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);


  useRefreshOnShow(loadMenus);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterPanelOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSaved() {
    loadMenus();
  }

  function openCreateModal() {
    setEditingMenu(null);
    setModalOpen(true);
  }

  function openEditModal(menu: Menu) {
    setViewingMenu(null);
    setEditingMenu(menu);
    setModalOpen(true);
  }

  async function handleDelete(menu: Menu) {
    const confirmed = window.confirm(
      `Delete "${menu.menuName}"? This can't be undone.`
    );
    if (!confirmed) return;

    try {
      await deleteMenuApi(menu.id);
      setViewingMenu(null);
      loadMenus();
    } catch (err) {
      console.error("Failed to delete menu:", err);
      window.alert(err instanceof Error ? err.message : "Failed to delete menu.");
    }
  }

  async function fetchAllFiltered(): Promise<Menu[]> {
    const data = await fetchMenus(search, 1, 1000, segment);
    return data.items;
  }

  async function handleExportExcel() {
    const all = await fetchAllFiltered();
    exportToExcel("products", "Products", PRODUCT_EXPORT_COLUMNS, all.map(toProductExportRow));
  }

  async function handleExportPdf() {
    const all = await fetchAllFiltered();
    exportToPdf("products", "Products — Export", PRODUCT_EXPORT_COLUMNS, all.map(toProductExportRow));
  }

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        {/* Top bar */}
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Master Data
              </>
            }
            search={
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                  }}
                  placeholder="Search..."
                  className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
                />
              </div>
            }
            filter={
              <div className="relative" ref={filterRef}>
                <button
                  onClick={() => setFilterPanelOpen((v) => !v)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Filters
                </button>

                {filterPanelOpen && (
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-parang-text">Filters</h3>
                      <button
                        type="button"
                        onClick={() => setFilterPanelOpen(false)}
                        className="text-xs text-parang-subtle hover:text-parang-text"
                      >
                        Close
                      </button>
                    </div>
                    <label className="block mb-4">
                      <span className="block text-sm font-medium text-parang-text mb-1.5">Segment</span>
                      <select
                        value={segment}
                        onChange={(e) => setSegment(e.target.value as MenuSegment | "")}
                        className="input"
                      >
                        <option value="">All Segments</option>
                        {(Object.entries(MENU_SEGMENT_LABELS) as [MenuSegment, string][]).map(
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          )
                        )}
                      </select>
                    </label>
                    <div className="flex justify-between items-center gap-3 pt-4 border-t border-parang-divider">
                      <button
                        type="button"
                        onClick={() => {
                          setSegment("");
                          setFilterPanelOpen(false);
                        }}
                        className="text-sm font-medium text-parang-subtle hover:text-status-low"
                      >
                        Reset all
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterPanelOpen(false);
                        }}
                        className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            }
          />

          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Products</h1>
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
                onClick={openCreateModal}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Product
              </button>
            </div>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <SummaryCard
              icon={<Utensils className="w-4 h-4" />}
              label="Total Menu"
              value={String(summary.totalMenu)}
            />
            <SummaryCard
              icon={<DollarSign className="w-4 h-4" />}
              label="Avg Selling Price"
              value={formatRupiah(summary.avgSellingPrice)}
            />
            <SummaryCard
              icon={<TrendingUp className="w-4 h-4" />}
              label="Avg COGS"
              value={formatRupiah(summary.avgCogs)}
            />
            <SummaryCard
              icon={<Percent className="w-4 h-4" />}
              label="Avg Margin"
              value={formatRupiah(summary.avgMargin)}
            />
          </div>

          {/* Divider — separates the header/summary area from the grid. */}
        </PageHeader>

        {/* Grid */}
        {loading && menus.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading products...</p>
        ) : menus.length === 0 ? (
          <p className="text-sm text-parang-subtle">No products found.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-stagger">
            {menus.map((menu) => (
              <MenuCard
                key={menu.id}
                menu={menu}
                onView={setViewingMenu}
                onEdit={openEditModal}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        <div className="flex items-center justify-end mt-8 pt-6 border-t border-parang-divider">
          <p className="text-sm text-parang-subtle font-mono">{total} products</p>
        </div>

      </main>

      {viewingMenu && (
        <MenuDetailModal
          menu={viewingMenu}
          onClose={() => setViewingMenu(null)}
          onEdit={openEditModal}
          onDelete={handleDelete}
        />
      )}

      {modalOpen && (
        <NewProductModal
          menu={editingMenu ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={handleSaved}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Products"
          confirmationPhrase="confirm reset products"
          warningText="This permanently deletes every product and its recipe. Past Sales Log entries are kept — they just keep showing the product name they sold under. This can't be undone."
          onConfirm={resetProductsData}
          onClose={() => setResetModalOpen(false)}
          onReset={() => loadMenus()}
        />
      )}
    </>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4 flex items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-info-container flex items-center justify-center text-parang-text shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-parang-subtle uppercase tracking-wide font-mono">
          {label}
        </p>
        <p className="text-lg font-bold text-parang-text truncate">{value}</p>
      </div>
    </div>
  );
}
