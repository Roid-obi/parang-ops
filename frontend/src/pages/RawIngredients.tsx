import { useEffect, useState, useCallback } from "react";
import {
  Search,
  SlidersHorizontal,
  Plus,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Info,
  Download,
  Upload,
} from "lucide-react";
import { displaySupplierInfo } from "../utils/supplierInfo";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import IngredientCard from "../components/IngredientCard";
import NewIngredientModal from "../components/NewIngredientModal";
import FilterPanel from "../components/FilterPanel";
import PurchaseFilterPanel from "../components/PurchaseFilterPanel";
import IngredientDetailModal from "../components/IngredientDetailModal";
import StockListDetailModal from "../components/StockListDetailModal";
import StockStatusModal from "../components/StockStatusModal";
import ResetConfirmModal from "../components/ResetConfirmModal";
import NewPurchaseModal from "../components/NewPurchaseModal";
import PurchaseHistory from "../components/purchases/PurchaseHistory";
import SegmentedToggle from "../components/SegmentedToggle";
import NewPackedStockModal from "../components/NewPackedStockModal";
import RepackedStockCard from "../components/RepackedStockCard";
import PackedStockDetailModal from "../components/PackedStockDetailModal";
import ExportMenu from "../components/ExportMenu";
import ImportStockListModal from "../components/ImportStockListModal";
import RowActionsMenu from "../components/RowActionsMenu";
import {
  deleteIngredient as deleteIngredientApi,
  fetchAllIngredients,
  fetchAllIngredientsForPurchase,
  fetchStockStatusOverview,
  resetStockData,
} from "../api/ingredients";
import { deriveStockTier, comparableLowStockThreshold, STOCK_TIER_LABELS } from "../utils/stockTier";
import { formatUnitCost } from "../utils/formatCost";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  deletePackedStock,
  fetchPackedStocks,
  fetchAllPackedStocks,
  updatePackedStock,
} from "../api/packedStock";
import { EMPTY_FILTERS, FilterState, RawIngredient } from "../types/ingredient";
import { EMPTY_PURCHASE_FILTERS, PurchaseFilterState } from "../types/purchase";
import { PackedStock } from "../types/packedStock";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

/** Repacked Stock is the only tab that still paginates — Stock List
 * and Stock Purchase both render their whole filtered list at once. */
const PAGE_SIZE = 6;

function countActiveFilters(filters: FilterState): number {
  let count = 0;
  if (filters.brand) count++;
  if (filters.stockCategory) count++;
  if (filters.subKategori) count++;
  if (filters.status.length) count++;
  if (filters.dibeliOleh) count++;
  if (filters.minHarga || filters.maxHarga) count++;
  if (filters.tanggalBeliFrom || filters.tanggalBeliTo) count++;
  if (filters.tanggalExpiredFrom || filters.tanggalExpiredTo) count++;
  return count;
}

/* ------------------------------------------------------------------ */
/* Export — column defs + row mappers shared by the Export button on   */
/* Stock List, Stock Purchase, and Repacked Stock. All three always     */
/* export the ENTIRE filtered list (every page matching the current    */
/* search/filters), not just the current page's rows/cards — see       */
/* ExportMenu's handlers.                                               */
/* ------------------------------------------------------------------ */

const STOCK_LIST_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Inventory Type", key: "category" },
  { header: "Category", key: "subCategory" },
  { header: "Item Name", key: "itemName" },
  { header: "Stock Planned", key: "stockPlanned" },
  { header: "Actual Stock", key: "actualStock" },
  { header: "Trigger Level", key: "triggerLevel" },
  { header: "Ref. Cost/Base Unit (IDR)", key: "referenceCost" },
  { header: "Current Cost/Base Unit (IDR)", key: "currentCost" },
  { header: "Total Value (IDR)", key: "totalValue" },
  { header: "Supplier", key: "supplier" },
  { header: "Contact", key: "contact" },
];

function toStockListExportRow(i: RawIngredient) {
  const supplierInfo = displaySupplierInfo(i);
  return {
    category: i.inventoryCategory?.inventoryType || "—",
    subCategory: i.inventoryCategory?.name || "—",
    itemName: i.namaBahan,
    stockPlanned: `${i.stockPlanned} ${i.planningUnit || i.satuan}`,
    actualStock: `${i.stok} ${i.satuan}`,
    triggerLevel: `${i.lowStockThreshold} ${i.lowStockThresholdUnit === "BASE" ? i.satuan : i.planningUnit || i.satuan}`,
    referenceCost: i.referenceCostPerBaseUnit
      ? `${formatUnitCost(i.referenceCostPerBaseUnit)} / ${i.satuan}`
      : "—",
    currentCost: i.currentCostPerBaseUnit
      ? `${formatUnitCost(i.currentCostPerBaseUnit)} / ${i.satuan}`
      : "—",
    totalValue: i.pricePerUnit
      ? Math.round(i.stockPlanned * i.pricePerUnit).toLocaleString("id-ID")
      : "—",
    supplier: supplierInfo.name || "—",
    contact: supplierInfo.contactPerson || "—",
  };
}

const PURCHASE_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Category", key: "category" },
  { header: "Sub-Category", key: "subCategory" },
  { header: "Item Name", key: "itemName" },
  { header: "Actual Stock", key: "actualStock" },
  { header: "Status", key: "status" },
  { header: "Avg Cost/Unit (IDR)", key: "avgCost" },
  { header: "Supplier", key: "supplier" },
  { header: "Last Purchase Date", key: "lastPurchaseDate" },
  { header: "Last Purchased By", key: "lastPurchasedBy" },
];

function toPurchaseExportRow(i: RawIngredient) {
  return {
    category: i.stockCategory || "—",
    subCategory: i.subKategori || "—",
    itemName: i.namaBahan,
    actualStock: `${i.stok} ${i.satuan}`,
    status: STOCK_TIER_LABELS[
      deriveStockTier(i.stok, comparableLowStockThreshold(i.lowStockThreshold, i))
    ],
    avgCost:
      i.hargaBeli && i.stok > 0
        ? Math.round(i.hargaBeli / i.stok).toLocaleString("id-ID")
        : "—",
    supplier: i.supplier || "—",
    lastPurchaseDate: i.tanggalBeli
      ? new Date(i.tanggalBeli).toLocaleDateString("en-GB")
      : "—",
    lastPurchasedBy: i.dibeliOleh || "—",
  };
}

const PACKED_EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Pack Name", key: "packName" },
  { header: "Source Ingredient", key: "sourceIngredient" },
  { header: "Category", key: "category" },
  { header: "Sub-Category", key: "subCategory" },
  { header: "Weight per Pack", key: "weightPerPack" },
  { header: "Stock Qty (packs)", key: "stockQty" },
  { header: "Total Weight", key: "totalWeight" },
  { header: "Packed By", key: "packedBy" },
  { header: "Packed At", key: "packedAt" },
];

function toPackedExportRow(p: PackedStock) {
  return {
    packName: p.packName,
    sourceIngredient: p.sourceIngredient?.namaBahan || "—",
    category: p.sourceIngredient?.stockCategory || "—",
    subCategory: p.sourceIngredient?.subKategori || "—",
    weightPerPack: `${p.weightPerPack} ${p.weightUnit}`,
    stockQty: p.stok,
    totalWeight: `${(p.stok * p.weightPerPack).toLocaleString("id-ID")} ${p.weightUnit}`,
    packedBy: p.packedBy,
    packedAt: new Date(p.packedAt).toLocaleDateString("en-GB"),
  };
}

type StockDatabaseTab = "stock-list" | "stock-purchase" | "repacked-stock";

interface RawIngredientsPageProps {
  /** Which of the three Database leaves to show first — driven by
   * which sidebar item was clicked (see App.tsx / Sidebar.tsx). */
  initialTab?: StockDatabaseTab;
  onNavigateTab: (page: DatabaseTab) => void;
}

// Stock List, Stock Purchase, and Repacked Stock are now all fully
// standalone pages — no more shared <DatabaseHeader> tab bar under the
// title. Stock List already worked this way; per an explicit
// follow-up request, Stock Purchase and Repacked Stock now follow the
// exact same pattern (own header, own title+actions row) — see each
// tab component below. Each of the three already has its own sidebar
// leaf (Master Data › Stock List; Inventory › Stock Purchases /
// Repacked Stock), so the in-page tab bar was pure duplication of
// navigation the sidebar already provides.

export default function RawIngredientsPage({
        initialTab = "stock-list",
        onNavigateTab,
      }: RawIngredientsPageProps) {
        // Deliberately NOT local state (no useState here). App.tsx keeps this
        // page mounted across all three Database leaves (Stock List/Purchase/
        // Repacked are all rendered by this same component instance), so a
        // sidebar click from e.g. Stock Purchase back to Stock List only ever
        // changes the `initialTab` PROP, not a fresh mount — a useState
        // initializer would ignore that later prop change entirely and the
        // page would look permanently stuck on whichever tab loaded first
        // (the Database children would appear unclickable). Deriving `tab`
        // straight from the prop keeps App's activeTab as the single source
        // of truth, so every sidebar click actually navigates.
        const tab = initialTab;
        const [statusModalOpen, setStatusModalOpen] = useState(false);

        function switchTab(next: StockDatabaseTab) {
          onNavigateTab(next);
        }

        return (
          <>

            <main className="page-main flex-1 min-w-0 animate-fade-in-up">
              {tab === "stock-list" && (
                <StockListTab tab={tab} onSwitchTab={switchTab} onOpenStatus={() => setStatusModalOpen(true)} />
              )}
              {tab === "stock-purchase" && (
                <StockPurchaseTab tab={tab} onSwitchTab={switchTab} onOpenStatus={() => setStatusModalOpen(true)} />
              )}
              {tab === "repacked-stock" && (
                <RepackedStockTab tab={tab} onSwitchTab={switchTab} onOpenStatus={() => setStatusModalOpen(true)} />
              )}
            </main>

            {statusModalOpen && <StockStatusModal onClose={() => setStatusModalOpen(false)} />}
          </>
        );
      }

      interface TabProps {
        tab: StockDatabaseTab;
        onSwitchTab: (next: StockDatabaseTab) => void;
        onOpenStatus: () => void;
      }

      /* ------------------------------------------------------------------ */
      /* Stock List — table view, fundamental planning data only (Total      */
      /* Value summary, no photo/cost group/expiry, no usage history),       */
      /* Reset gated by a typed confirmation phrase.                         */
      /* ------------------------------------------------------------------ */

      function StockListTab({ tab, onSwitchTab }: TabProps) {
        const [ingredients, setIngredients] = useState<RawIngredient[]>([]);
        const [search, setSearch] = useState("");
        const debouncedSearch = useDebouncedValue(search);
        const [loading, setLoading] = useState(true);

        const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
        const [filterPanelOpen, setFilterPanelOpen] = useState(false);

        const [modalOpen, setModalOpen] = useState(false);
        const [editingIngredient, setEditingIngredient] = useState<RawIngredient | null>(null);
        const [viewingIngredient, setViewingIngredient] = useState<RawIngredient | null>(null);
        const [resetModalOpen, setResetModalOpen] = useState(false);
        const [importModalOpen, setImportModalOpen] = useState(false);

        // Total Value / Total Item summarize the whole stock list, not just
        // the current page — fetched separately from the same overview the
        // Stock Status modal uses.
        const [totalValue, setTotalValue] = useState(0);
        const [totalItemCount, setTotalItemCount] = useState(0);

        const load = useCallback(async () => {
          setLoading(true);
          try {
            // No pagination on Stock List anymore — the table shows every
            // item matching the current search/filters at once, so this is
            // the same call Export already made.
            const [items, overview] = await Promise.all([
              fetchAllIngredients(debouncedSearch, filters),
              fetchStockStatusOverview(),
            ]);
            setIngredients(items);
            const all = [...overview.available, ...overview.critical];
            // Total Value is Stock List's own planning metric — Stock
            // Planned × Price per Unit, per spec — NOT the actual purchase
            // cost basis (hargaBeli), which most freshly-planned items won't
            // even have yet.
            setTotalValue(
              all.reduce((sum, i) => sum + i.stockPlanned * (i.pricePerUnit ?? 0), 0)
            );
            setTotalItemCount(all.length);
          } catch (err) {
            console.error("Failed to load ingredients:", err);
          } finally {
            setLoading(false);
          }
        }, [debouncedSearch, filters]);

        useEffect(() => {
          load();
        }, [load]);

        useRefreshOnShow(load);

        function openCreateModal() {
          setEditingIngredient(null);
          setModalOpen(true);
        }

        function openEditModal(ingredient: RawIngredient) {
          setViewingIngredient(null);
          setEditingIngredient(ingredient);
          setModalOpen(true);
        }

        async function handleDelete(ingredient: RawIngredient) {
          const confirmed = window.confirm(`Delete "${ingredient.namaBahan}"? This can't be undone.`);
          if (!confirmed) return;
          try {
            await deleteIngredientApi(ingredient.id);
            setViewingIngredient(null);
            load();
          } catch (err) {
            window.alert(err instanceof Error ? err.message : "Failed to delete ingredient.");
          }
        }

        function applyFilters(next: FilterState) {
          setFilters(next);
          setFilterPanelOpen(false);
        }

        function resetFilters() {
          setFilters(EMPTY_FILTERS);
          setFilterPanelOpen(false);
        }

        async function handleExportExcel() {
          const all = await fetchAllIngredients(search, filters);
          exportToExcel(
            "stock-list",
            "Stock List",
            STOCK_LIST_EXPORT_COLUMNS,
            all.map(toStockListExportRow)
          );
        }

        async function handleExportPdf() {
          const all = await fetchAllIngredients(search, filters);
          exportToPdf(
            "stock-list",
            "Stock List — Export",
            STOCK_LIST_EXPORT_COLUMNS,
            all.map(toStockListExportRow)
          );
        }

        const activeFilterCount = countActiveFilters(filters);

        return (
          <>
            {/* Standalone header — Stock List, Stock Purchase, and Repacked
                Stock are all fully independent pages now (no more shared
                in-page tab bar between them); each is reachable from its own
                sidebar leaf instead. */}
            <PageHeader>
              <TopBar
                breadcrumb={
                  <>
                    Main <span className="mx-1">›</span> Master Data
                  </>
                }
                search={
                  <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                    <Search className="w-4 h-4 text-parang-subtle" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search..."
                      className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
                    />
                  </div>
                }
                filter={
                  <div className="relative">
                    <button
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
                        initialFilters={filters}
                        onApply={applyFilters}
                        onReset={resetFilters}
                        onClose={() => setFilterPanelOpen(false)}
                      />
                    )}
                  </div>
                }
              />

              {/* Title + every action button in one row, left to right exactly
                  as specified: Reset, Export, Download Template, Import Data,
                  New Item (renamed from "New Stock List") — same handlers/
                  components as before, just relocated out of the old Month/
                  Year-filter-adjacent row and the old Summary-cards-adjacent
                  row into here. */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Stock List</h1>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => setResetModalOpen(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reset
                  </button>
                  <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} />
                  {/* A plain anchor with `download`, not a click handler: the
                      browser saves the file straight from /public with no
                      navigation and no new tab, and the bytes served are the
                      template file exactly as supplied. */}
                  <a
                    href="/Template_Input_Stock_List_ParangOps.xlsx"
                    download="Template_Input_Stock_List_ParangOps.xlsx"
                    className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                  >
                    <Download className="w-4 h-4" />
                    Download Template
                  </a>
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                  >
                    <Upload className="w-4 h-4" />
                    Import Data
                  </button>
                  <button
                    onClick={openCreateModal}
                    className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
                  >
                    <Plus className="w-4 h-4" />
                    New Item
                  </button>
                </div>
              </div>
            </PageHeader>


          {/* Table */}
          {loading && ingredients.length === 0 ? (
            <p className="text-sm text-parang-subtle">Loading stock list...</p>
          ) : ingredients.length === 0 ? (
            <p className="text-sm text-parang-subtle">No items found.</p>
          ) : (
            /* `table-fixed` + explicit column widths is what keeps this
               inside the available width: with the default auto layout
               the browser sizes columns to their widest cell, so one
               long item or supplier name pushed the table into a
               horizontal scroll. Fixed layout also makes `truncate` on
               a <td> actually take effect. Widths sum to 100%. */
            <div className="bg-white rounded-lg border border-parang-outline/30 overflow-hidden">
              <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm min-w-[720px] lg:min-w-0">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                    <th className="px-3.5 py-2 font-semibold w-[11%]">Inventory Type</th>
                    <th className="px-3.5 py-2 font-semibold w-[11%]">Category</th>
                    <th className="px-3.5 py-2 font-semibold w-[15%]">Item Name</th>
                    <th className="px-3.5 py-2 font-semibold w-[10%]">Stock Planned</th>
                    <th className="px-3.5 py-2 font-semibold w-[10%]">Actual Stock</th>
                    <th className="px-3.5 py-2 font-semibold w-[15%]">Ref. Cost/Purchase Unit</th>
                    <th className="px-3.5 py-2 font-semibold w-[11%]">Total Value (IDR)</th>
                    <th className="px-3.5 py-2 font-semibold w-[12%]">Supplier</th>
                    {/* Header text dropped per spec — the ⋮ menu stays.
                        Still named for screen readers. */}
                    <th className="px-2 py-2 font-semibold w-[5%]">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ingredients.map((ing) => (
                    <tr
                      key={ing.id}
                      onClick={() => setViewingIngredient(ing)}
                      className="border-t border-parang-divider hover:bg-gray-50 cursor-pointer"
                    >
                      <td
                        className="px-3.5 py-2 text-parang-text truncate"
                        title={ing.inventoryCategory?.inventoryType || undefined}
                      >
                        {ing.inventoryCategory?.inventoryType || "—"}
                      </td>
                      <td
                        className="px-3.5 py-2 text-parang-text truncate"
                        title={ing.inventoryCategory?.name || undefined}
                      >
                        {ing.inventoryCategory?.name || "—"}
                      </td>
                      <td
                        className="px-3.5 py-2 font-semibold text-parang-text truncate"
                        title={ing.namaBahan}
                      >
                        {ing.namaBahan}
                      </td>
                      <td className="px-3.5 py-2 font-mono font-semibold text-parang-text truncate">
                        {ing.stockPlanned} {ing.planningUnit || ing.satuan}
                      </td>
                      <td
                        className={`px-3.5 py-2 font-mono truncate ${
                          ing.stok <= 0
                            ? "text-status-low font-semibold"
                            : (!ing.planningUnit || ing.lowStockThresholdUnit === "BASE") &&
                              ing.stok <= ing.lowStockThreshold
                            ? "text-amber-700 font-semibold"
                            : "text-parang-subtle"
                        }`}
                        title={
                          ing.planningUnit && ing.lowStockThresholdUnit !== "BASE"
                            ? "Trigger Level is planned in the Purchase Unit, so it can't be compared to Actual Stock (always in the Base Unit) — only true zero stock is flagged here."
                            : undefined
                        }
                      >
                        {ing.stok} {ing.satuan}
                      </td>
                      {/* Level 1 of the cost hierarchy, shown in the unit the
                          item is actually BOUGHT in — that's `pricePerUnit`
                          as stored, so no conversion is needed here (the
                          server's referenceCostPerBaseUnit divides it down
                          by weightPerPack and is still used by every
                          downstream level). */}
                      <td
                        className="px-3.5 py-2 font-mono text-parang-text truncate"
                        title="Planned price per Purchase Unit — editable via Edit."
                      >
                        {ing.pricePerUnit
                          ? `${formatUnitCost(ing.pricePerUnit)} / ${ing.planningUnit || ing.satuan}`
                          : "—"}
                      </td>
                      <td className="px-3.5 py-2 font-mono font-semibold text-parang-text truncate">
                        {ing.pricePerUnit
                          ? (ing.stockPlanned * ing.pricePerUnit).toLocaleString("id-ID")
                          : "—"}
                      </td>
                      {(() => {
                        const info = displaySupplierInfo(ing);
                        const label = info.name
                          ? `${info.name}${info.count > 1 ? ` +${info.count - 1} more` : ""}`
                          : "—";
                        return (
                          <td
                            className="px-3.5 py-2 text-parang-text truncate"
                            title={info.name ? label : undefined}
                          >
                            {label}
                          </td>
                        );
                      })()}
                      <td className="px-2 py-2">
                        <RowActionsMenu
                          label={ing.namaBahan}
                          onEdit={() => openEditModal(ing)}
                          onDelete={() => handleDelete(ing)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {viewingIngredient && (
            <StockListDetailModal
              ingredient={viewingIngredient}
              onClose={() => setViewingIngredient(null)}
              onEdit={openEditModal}
              onDelete={handleDelete}
            />
          )}
          {modalOpen && (
            <NewIngredientModal
              ingredient={editingIngredient ?? undefined}
              onClose={() => setModalOpen(false)}
              onSaved={() => load()}
            />
          )}
          {importModalOpen && (
            <ImportStockListModal
              onClose={() => setImportModalOpen(false)}
              onImported={load}
            />
          )}
          {resetModalOpen && (
            <ResetConfirmModal
              title="Reset Stock Data"
              confirmationPhrase="confirm reset stock list"
              warningText="This permanently deletes all stock planning data. Items still used in a recipe or with sales/prep history are kept automatically. This can't be undone."
              onConfirm={resetStockData}
              onClose={() => setResetModalOpen(false)}
              onReset={() => load()}
            />
          )}
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    /* Stock Purchase — standalone page (own header, no shared tab bar),   */
    /* 4-column card grid with no pagination. "New Item" is the renamed    */
    /* successor to "New Purchase" (same modal/handler) — Unplanned        */
    /* Purchase is gone entirely, so every purchase now has to reference   */
    /* an existing Stock List item.                                        */
    /* ------------------------------------------------------------------ */

    function StockPurchaseTab({ onOpenStatus }: TabProps) {
      const [ingredients, setIngredients] = useState<RawIngredient[]>([]);
      const [search, setSearch] = useState("");
      const debouncedSearch = useDebouncedValue(search);
      const [loading, setLoading] = useState(true);
      const [viewingIngredient, setViewingIngredient] = useState<RawIngredient | null>(null);
      const [editingIngredient, setEditingIngredient] = useState<RawIngredient | null>(null);
      const [editModalOpen, setEditModalOpen] = useState(false);
      const [newPurchaseOpen, setNewPurchaseOpen] = useState(false);
      const [view, setView] = useState<"items" | "history">("items");
      const [historyVersion, setHistoryVersion] = useState(0);
      const [resetModalOpen, setResetModalOpen] = useState(false);

      const [filters, setFilters] = useState<PurchaseFilterState>(EMPTY_PURCHASE_FILTERS);
      const [filterPanelOpen, setFilterPanelOpen] = useState(false);

      // No pagination anymore — the 4-column grid shows every ingredient
      // matching the current search/filters at once, so this is now the
      // page's only fetch (previously also used just for Export and the
      // now-removed Total Value/Critical Alerts summary cards).
      const load = useCallback(async () => {
        setLoading(true);
        try {
          const data = await fetchAllIngredientsForPurchase(filters, debouncedSearch);
          setIngredients(data);
        } catch (err) {
          console.error("Failed to load ingredients:", err);
        } finally {
          setLoading(false);
        }
      }, [debouncedSearch, filters]);

      useEffect(() => {
        load();
      }, [load]);

      useRefreshOnShow(load);

      function applyFilters(next: PurchaseFilterState) {
        setFilters(next);
        setFilterPanelOpen(false);
      }

      function resetFilters() {
        setFilters(EMPTY_PURCHASE_FILTERS);
        setFilterPanelOpen(false);
      }

      const activeFilterCount = Object.values(filters).filter(Boolean).length;

      async function handleDelete(ingredient: RawIngredient) {
        const confirmed = window.confirm(`Delete "${ingredient.namaBahan}"? This can't be undone.`);
        if (!confirmed) return;
        try {
          await deleteIngredientApi(ingredient.id);
          setViewingIngredient(null);
          load();
        } catch (err) {
          window.alert(err instanceof Error ? err.message : "Failed to delete ingredient.");
        }
      }

      async function handleExportExcel() {
        const all = await fetchAllIngredientsForPurchase(filters, search);
        exportToExcel(
          "stock-purchase",
          "Stock Purchase",
          PURCHASE_EXPORT_COLUMNS,
          all.map(toPurchaseExportRow)
        );
      }

      async function handleExportPdf() {
        const all = await fetchAllIngredientsForPurchase(filters, search);
        exportToPdf(
          "stock-purchase",
          "Stock Purchase — Export",
          PURCHASE_EXPORT_COLUMNS,
          all.map(toPurchaseExportRow)
        );
      }

      return (
        <>
          {/* Standalone header — same pattern Stock List already uses, no
              more shared <DatabaseHeader> tab bar underneath. */}
          <PageHeader>
            <TopBar
              breadcrumb={
                <>
                  Main <span className="mx-1">›</span> Inventory
                </>
              }
              search={
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                  <Search className="w-4 h-4 text-parang-subtle" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search..."
                    className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
                  />
                </div>
              }
              filter={
                // Filters and Export act on the item cards; the history has its own.
                view === "items" && (
                  <div className="relative">
                    <button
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
                      <PurchaseFilterPanel
                        initialFilters={filters}
                        onApply={applyFilters}
                        onReset={resetFilters}
                        onClose={() => setFilterPanelOpen(false)}
                      />
                    )}
                  </div>
                )
              }
            />

            {/* Title + every action button in one row, left to right exactly
                as the reference screenshot: Reset, Stock Status, Export, New
                Item (renamed from "New Purchase" — same modal/handler).
                Reset reuses Stock List's own resetStockData/"confirm reset
                stock list" action rather than a second one — Stock Purchase
                is a view over the exact same RawIngredient/Purchase data
                Stock List's Reset already wipes, not a separate domain. */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Stock Purchase</h1>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => setResetModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset
                </button>
                <button
                  onClick={onOpenStatus}
                  className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  <Info className="w-4 h-4" />
                  Stock Status
                </button>
                {view === "items" && (
                  <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} />
                )}
                <button
                  onClick={() => setNewPurchaseOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
                >
                  <Plus className="w-4 h-4" />
                  New Item
                </button>
              </div>
            </div>
          </PageHeader>

        <div className="mb-6">
          <SegmentedToggle
            options={[
              { value: "items", label: "Stok Barang" },
              { value: "history", label: "Riwayat Pembelian" },
            ]}
            value={view}
            onChange={setView}
          />
        </div>

        {view === "history" ? (
          <PurchaseHistory search={debouncedSearch} refreshKey={historyVersion} />
        ) : loading && ingredients.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading stock purchase list...</p>
        ) : ingredients.length === 0 ? (
          <p className="text-sm text-parang-subtle">No items found.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-stagger">
            {ingredients.map((ingredient) => (
              <IngredientCard
                key={ingredient.id}
                ingredient={ingredient}
                onView={setViewingIngredient}
                onEdit={(ing) => {
                  setEditingIngredient(ing);
                  setEditModalOpen(true);
                }}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        {viewingIngredient && (
          <IngredientDetailModal
            ingredient={viewingIngredient}
            onClose={() => setViewingIngredient(null)}
            onEdit={(ing) => {
              setViewingIngredient(null);
              setEditingIngredient(ing);
              setEditModalOpen(true);
            }}
            onDelete={handleDelete}
            onChanged={() => load()}
          />
        )}
        {editModalOpen && (
          <NewIngredientModal
            ingredient={editingIngredient ?? undefined}
            onClose={() => setEditModalOpen(false)}
            onSaved={() => load()}
          />
        )}
        {newPurchaseOpen && (
          <NewPurchaseModal
            onClose={() => setNewPurchaseOpen(false)}
            onSaved={() => {
              load();
              setHistoryVersion((v) => v + 1);
            }}
          />
        )}
        {resetModalOpen && (
          <ResetConfirmModal
            title="Reset Stock Purchase"
            confirmationPhrase="confirm reset stock purchase"
            warningText="This permanently deletes all stock planning and purchase data. Items still used in a recipe or with sales/prep history are kept automatically. This can't be undone."
            onConfirm={(text) => resetStockData(text, "stock-purchase")}
            onClose={() => setResetModalOpen(false)}
            onReset={() => load()}
          />
        )}
      </>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Repacked Stock — card grid, New Packed Item.                       */
  /* ------------------------------------------------------------------ */

  function RepackedStockTab({ onOpenStatus }: TabProps) {
    const [items, setItems] = useState<PackedStock[]>([]);
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebouncedValue(search);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [newModalOpen, setNewModalOpen] = useState(false);
    const [viewingItem, setViewingItem] = useState<PackedStock | null>(null);

    const load = useCallback(async () => {
      setLoading(true);
      try {
        const data = await fetchPackedStocks(debouncedSearch, page, PAGE_SIZE);
        setItems(data.items);
        setTotalPages(data.pagination.totalPages || 1);
        setTotal(data.pagination.total);
      } catch (err) {
        console.error("Failed to load repacked stock:", err);
      } finally {
        setLoading(false);
      }
    }, [debouncedSearch, page]);

    useEffect(() => {
      load();
    }, [load]);

    useRefreshOnShow(load);

    async function handleDelete(item: PackedStock) {
      const confirmed = window.confirm(
        `Delete "${item.packName}"? Any remaining packs will be restored to the source ingredient's stock.`
      );
      if (!confirmed) return;
      try {
        await deletePackedStock(item.id);
        setViewingItem(null);
        load();
      } catch (err) {
        window.alert(err instanceof Error ? err.message : "Failed to delete repacked stock.");
      }
    }

    async function handleRename(item: PackedStock) {
      const name = window.prompt("Rename pack", item.packName);
      if (!name || name === item.packName) return;
      try {
        await updatePackedStock(item.id, name);
        load();
      } catch (err) {
        window.alert(err instanceof Error ? err.message : "Failed to rename repacked stock.");
      }
    }

    async function handleExportExcel() {
      const all = await fetchAllPackedStocks(search);
      exportToExcel(
        "repacked-stock",
        "Repacked Stock",
        PACKED_EXPORT_COLUMNS,
        all.map(toPackedExportRow)
      );
    }

    async function handleExportPdf() {
      const all = await fetchAllPackedStocks(search);
      exportToPdf(
        "repacked-stock",
        "Repacked Stock — Export",
        PACKED_EXPORT_COLUMNS,
        all.map(toPackedExportRow)
      );
    }

    return (
      <>
        {/* Standalone header — same pattern Stock List/Stock Purchase
            already use, no more shared <DatabaseHeader> tab bar
            underneath. */}
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Inventory
              </>
            }
            search={
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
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
            }
          />

          {/* Title + every action button on one row, same layout Stock List
              and Stock Purchase already use — Stock Status used to sit in
              its own right-aligned row underneath, which read as a second,
              unrelated toolbar. */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Repacked Stock</h1>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={onOpenStatus}
                className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
              >
                <Info className="w-4 h-4" />
                Stock Status
              </button>
              <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} />
              <button
                onClick={() => setNewModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Packed Item
              </button>
            </div>
          </div>
        </PageHeader>


      {loading && items.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading repacked stock...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-parang-subtle">No repacked stock yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-stagger">
          {items.map((item) => (
            <RepackedStockCard
              key={item.id}
              packedStock={item}
              onView={setViewingItem}
              onEdit={handleRename}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} shown={items.length} total={total} onPage={setPage} />

      {viewingItem && (
        <PackedStockDetailModal
          packedStock={viewingItem}
          onClose={() => setViewingItem(null)}
          onEdit={(item) => {
            setViewingItem(null);
            handleRename(item);
          }}
          onDelete={handleDelete}
        />
      )}
      {newModalOpen && (
        <NewPackedStockModal onClose={() => setNewModalOpen(false)} onSaved={() => load()} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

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
  // Nothing to actually page through — showing a single disabled "1"
  // button flanked by disabled arrows was pure clutter, not a real
  // control.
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
