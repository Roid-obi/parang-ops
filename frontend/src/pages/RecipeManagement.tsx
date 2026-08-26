import { useEffect, useState, useCallback } from "react";
import {
  Search,
  Download,
  Plus,
  ChevronLeft,
  ChevronRight,
  Utensils,
  DollarSign,
  Percent,
  TrendingUp,
} from "lucide-react";
import Sidebar from "../components/Sidebar";
import MenuCard from "../components/MenuCard";
import NewRecipeModal from "../components/NewRecipeModal";
import MenuDetailModal from "../components/MenuDetailModal";
import { fetchMenus, deleteMenu as deleteMenuApi } from "../api/menus";
import { Menu, MenuSummary } from "../types/menu";
import { DatabaseTab } from "../types/navigation";

const PAGE_SIZE = 6;

const EMPTY_SUMMARY: MenuSummary = {
  totalMenu: 0,
  avgSellingPrice: 0,
  avgCogs: 0,
  avgMargin: 0,
};

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
}

interface RecipeManagementPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

export default function RecipeManagementPage({
  onNavigateTab,
}: RecipeManagementPageProps) {
  const [menus, setMenus] = useState<Menu[]>([]);
  const [summary, setSummary] = useState<MenuSummary>(EMPTY_SUMMARY);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null);
  const [viewingMenu, setViewingMenu] = useState<Menu | null>(null);

  const loadMenus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchMenus(search, page, PAGE_SIZE);
      setMenus(data.items);
      setTotalPages(data.pagination.totalPages || 1);
      setTotal(data.pagination.total);
      setSummary(data.summary);
    } catch (err) {
      console.error("Failed to load menus:", err);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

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

  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar activePage="recipe-management" onNavigate={onNavigateTab} />

      <main className="flex-1 min-w-0 px-10 py-8">
        {/* Breadcrumb */}
        <p className="text-xs tracking-wide text-parang-subtle uppercase mb-2 font-mono">
          Inventory <span className="mx-1">›</span> Database
        </p>

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-3xl font-bold text-parang-text">Recipe Management</h1>
          <div className="flex items-center gap-3">
            <button className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50">
              <Download className="w-4 h-4" />
              Export
            </button>
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep"
            >
              <Plus className="w-4 h-4" />
              New Menu/Recipe
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-6 border-b border-parang-divider mb-6">
          <button
            onClick={() => onNavigateTab("stock-list")}
            className="pb-3 text-sm font-medium text-parang-subtle hover:text-parang-text"
          >
            Stock List
          </button>
          <button className="pb-3 text-sm font-semibold text-parang-text border-b-2 border-parang-text">
            Recipe Management
          </button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-4 gap-4 mb-6">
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

        {/* Search */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white">
            <Search className="w-4 h-4 text-parang-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search..."
              className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
            />
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <p className="text-sm text-parang-subtle">Loading menus...</p>
        ) : menus.length === 0 ? (
          <p className="text-sm text-parang-subtle">No menus found.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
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

        {/* Pagination */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-parang-divider">
          <p className="text-sm text-parang-subtle font-mono">
            Showing {menus.length} of {total} menus
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {Array.from({ length: Math.min(totalPages, 3) }, (_, i) => i + 1).map(
              (p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-9 h-9 rounded-md text-sm font-medium font-mono ${
                    p === page
                      ? "bg-parang-text text-white"
                      : "border border-parang-outline bg-white text-parang-text hover:bg-gray-50"
                  }`}
                >
                  {p}
                </button>
              )
            )}
            {totalPages > 3 && <span className="px-1 text-parang-subtle">...</span>}
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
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
        <NewRecipeModal
          menu={editingMenu ?? undefined}
          onClose={() => setModalOpen(false)}
          onSaved={handleSaved}
        />
      )}
    </div>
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
    <div className="bg-white rounded-xl border border-parang-outline/30 shadow-sm p-4 flex items-center gap-3">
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
