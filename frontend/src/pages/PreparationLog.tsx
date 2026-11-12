import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal, Plus, RotateCcw, Pencil } from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import ExportMenu from "../components/ExportMenu";
import ResetConfirmModal from "../components/ResetConfirmModal";
import PrepLogCard from "../components/prepLog/PrepLogCard";
import AddPrepLogModal from "../components/prepLog/AddPrepLogModal";
import PrepLogDetailsModal from "../components/prepLog/PrepLogDetailsModal";
import PrepBatchFormModal from "../components/prepLog/PrepBatchFormModal";
import { MONTH_NAMES, formatBatchRange } from "../components/prepLog/prepBatchUtils";
import { fetchPrepBatches } from "../api/prepBatches";
import { deletePreparedIngredient, fetchLoggedPrepStock } from "../api/preparedIngredients";
import { fetchActivePrepCategories, fetchAllPrepItems } from "../api/prep";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import { PreparedIngredient } from "../types/preparedIngredient";
import { EMPTY_PREP_LOG_FILTERS, PrepBatch, PrepLogFilterState } from "../types/prepLog";
import { PrepCategory } from "../types/category";
import { PrepItem } from "../types/prepItem";
import { DatabaseTab } from "../types/navigation";
import { useRefreshOnShow } from "../context/PageActivityContext";

const RESET_PHRASE = "confirm reset preparation log";

/** This year and the four before it — prep history doesn't reach
 * further back than the app has existed. */
const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);


const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Item Name", key: "name" },
  { header: "Prep Category", key: "prepCategoryName" },
  { header: "Stock Qty", key: "stockQty" },
  { header: "Last Update", key: "lastUpdate" },
  { header: "Ingredients", key: "ingredients" },
];

function toExportRow(item: PreparedIngredient) {
  return {
    name: item.name,
    prepCategoryName: item.prepCategoryName || "—",
    stockQty: `${Number(item.stok.toFixed(2))} ${item.satuan}`,
    lastUpdate: item.lastLoggedAt ? new Date(item.lastLoggedAt).toLocaleString("en-GB") : "—",
    ingredients: item.ingredients.map((i) => i.name).join(", ") || "—",
  };
}

function countActiveFilters(f: PrepLogFilterState) {
  return [f.prepCategoryId, f.prepItemId, f.stockState].filter(Boolean).length;
}

interface PreparationLogPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Inventory › Preparation Log — one card per Prep Item recipe, showing
 * the stock pool that every batch of it accumulates into.
 *
 * Search and filtering run client-side over the full list: the card
 * grid has no pagination, so the page fetches every pool in one request
 * anyway and a round trip per keystroke would buy nothing.
 */
export default function PreparationLogPage({ onNavigateTab }: PreparationLogPageProps) {
  const [items, setItems] = useState<PreparedIngredient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<PrepLogFilterState>(EMPTY_PREP_LOG_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [categories, setCategories] = useState<PrepCategory[]>([]);
  const [prepItems, setPrepItems] = useState<PrepItem[]>([]);

  // Year/Month/Batch bar. Batches are manually-defined rows in the DB
  // (see PrepBatch), numbered from 1 each month. Picking a month shows
  // pools with a log filed under any of its batches; picking a batch
  // narrows to that batch. Month/batch both start empty ("all"), so the
  // page opens showing everything.
  const [year, setYear] = useState(new Date().getFullYear());
  /** 0–11, matching the <select>; the API takes 1–12. */
  const [month, setMonth] = useState<number | "">("");
  const [batchId, setBatchId] = useState("");
  const [batches, setBatches] = useState<PrepBatch[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [batchModal, setBatchModal] = useState<{ editing: PrepBatch | null } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState<PreparedIngredient | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Only recipes with a manually-submitted batch behind them —
      // defining a Prep Item must never make a card appear here.
      setItems(await fetchLoggedPrepStock());
    } catch (err) {
      console.error("Failed to load prep stock:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBatches = useCallback(async () => {
    if (month === "") {
      setBatches([]);
      return;
    }
    setBatchesLoading(true);
    try {
      setBatches(await fetchPrepBatches(year, month + 1));
    } catch (err) {
      console.error("Failed to load prep batches:", err);
      setBatches([]);
    } finally {
      setBatchesLoading(false);
    }
  }, [year, month]);

  const reloadAll = useCallback(() => {
    load();
    loadBatches();
  }, [load, loadBatches]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  // A selected batch belongs to one year+month — drop it once that
  // month's list no longer contains it.
  useEffect(() => {
    if (batchId && !batchesLoading && !batches.some((b) => b.id === batchId)) setBatchId("");
  }, [batches, batchId, batchesLoading]);

  useRefreshOnShow(reloadAll);

  useEffect(() => {
    fetchActivePrepCategories().then(setCategories).catch(() => {});
    fetchAllPrepItems().then(setPrepItems).catch(() => {});
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Pools with a log filed under the selected batch, or under any of
    // the selected month's batches. null = no month picked, show all.
    let inPeriod: Set<string> | null = null;
    if (month !== "") {
      const scope = batchId ? batches.filter((b) => b.id === batchId) : batches;
      inPeriod = new Set(scope.flatMap((b) => b.preparedIngredientIds));
    }
    return items.filter((item) => {
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.prepCategoryName ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      if (filters.prepCategoryId && item.prepCategoryId !== filters.prepCategoryId) return false;
      if (filters.prepItemId && item.prepItemId !== filters.prepItemId) return false;
      if (filters.stockState === "IN" && item.stok <= 0) return false;
      if (filters.stockState === "OUT" && item.stok > 0) return false;
      if (inPeriod && !inPeriod.has(item.id)) return false;
      return true;
    });
  }, [items, search, filters, month, batchId, batches]);

  const selectedBatch = batches.find((b) => b.id === batchId) ?? null;

  async function handleDelete(item: PreparedIngredient) {
    const confirmed = window.confirm(
      `Delete "${item.name}"? Its prep log history goes with it. Packs already consumed are NOT restored — that consumption really happened.`
    );
    if (!confirmed) return;
    try {
      await deletePreparedIngredient(item.id);
      setViewing(null);
      load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete prep stock.");
    }
  }

  function handleExportExcel() {
    exportToExcel("preparation-log", "Preparation Log", EXPORT_COLUMNS, visible.map(toExportRow));
  }

  function handleExportPdf() {
    exportToPdf(
      "preparation-log",
      "Preparation Log — Export",
      EXPORT_COLUMNS,
      visible.map(toExportRow)
    );
  }

  const activeFilterCount = countActiveFilters(filters);

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Inventory
              </>
            }
            search={
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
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
                    categories={categories}
                    prepItems={prepItems}
                    initialFilters={filters}
                    onApply={(next) => {
                      setFilters(next);
                      setFilterPanelOpen(false);
                    }}
                    onReset={() => {
                      setFilters(EMPTY_PREP_LOG_FILTERS);
                      setFilterPanelOpen(false);
                    }}
                    onClose={() => setFilterPanelOpen(false)}
                  />
                )}
              </div>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Preparation Log</h1>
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
                onClick={() => setModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Item
              </button>
            </div>
          </div>
        </PageHeader>

        {/* Year / Month / Batch bar */}
        <div className="flex flex-wrap items-end gap-6 bg-info-container rounded-lg px-5 py-4 mb-6">
          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
              Year
            </span>
            <select
              value={year}
              onChange={(e) => {
                setYear(Number(e.target.value));
                setBatchId("");
              }}
              className="input bg-white w-28"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
              Month
            </span>
            <select
              value={month}
              onChange={(e) => {
                setMonth(e.target.value === "" ? "" : Number(e.target.value));
                // Batches belong to one month — a new month starts unselected.
                setBatchId("");
              }}
              className="input bg-white w-36"
            >
              <option value="">All months</option>
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
              Batch Classification
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {month === "" ? (
                <span className="text-sm text-parang-subtle py-2">
                  Pick a month to see and add its batches.
                </span>
              ) : batchesLoading && batches.length === 0 ? (
                <span className="text-sm text-parang-subtle py-2">Loading batches...</span>
              ) : (
                <>
                  {batches.length === 0 && (
                    <span className="text-sm text-parang-subtle py-2">No batches this month yet.</span>
                  )}
                  {batches.map((b) => {
                    const active = batchId === b.id;
                    return (
                      <div
                        key={b.id}
                        className={`flex items-stretch rounded-md border text-sm font-medium overflow-hidden ${
                          active
                            ? "bg-accent-primary text-white border-accent-primary"
                            : "bg-white border-parang-outline text-parang-text"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setBatchId((prev) => (prev === b.id ? "" : b.id))}
                          title={b.notes ?? undefined}
                          className={`px-4 py-2 text-left ${active ? "" : "hover:bg-gray-50"}`}
                        >
                          Batch {b.batchNumber}
                          <span className={`ml-1.5 font-normal ${active ? "text-white/80" : "text-parang-subtle"}`}>
                            ({formatBatchRange(b)})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBatchModal({ editing: b })}
                          aria-label={`Edit Batch ${b.batchNumber}`}
                          title="Edit dates"
                          className={`px-2 border-l ${
                            active
                              ? "border-white/30 hover:bg-white/10"
                              : "border-parang-outline text-parang-subtle hover:bg-gray-50 hover:text-parang-text"
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setBatchModal({ editing: null })}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-md border border-dashed border-accent-primary text-accent-primary text-sm font-medium bg-white hover:bg-parang-highlight"
                  >
                    <Plus className="w-4 h-4" />
                    Batch
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading preparation log...</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-parang-subtle">
            {items.length === 0
              ? 'No prep batches logged yet — use "New Item" to log your first one.'
              : "No prep stock matches the current search or filters."}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 animate-stagger">
            {visible.map((item) => (
              <PrepLogCard key={item.id} item={item} onView={setViewing} onDelete={handleDelete} />
            ))}
          </div>
        )}
      </main>

      {viewing && (
        <PrepLogDetailsModal
          item={viewing}
          onClose={() => setViewing(null)}
          onDelete={handleDelete}
        />
      )}

      {modalOpen && (
        <AddPrepLogModal
          onClose={() => setModalOpen(false)}
          onSaved={reloadAll}
          defaultYear={month === "" ? undefined : year}
          defaultMonth={month === "" ? undefined : month + 1}
          defaultBatchId={selectedBatch?.id}
        />
      )}

      {batchModal && month !== "" && (
        <PrepBatchFormModal
          year={year}
          month={month + 1}
          batches={batches}
          editing={batchModal.editing}
          onClose={() => setBatchModal(null)}
          onSaved={(saved) => {
            loadBatches();
            // A brand-new batch becomes the selection, ready to log into.
            if (saved && !batchModal.editing) setBatchId(saved.id);
          }}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Preparation Log"
          confirmationPhrase={RESET_PHRASE}
          warningText="This permanently deletes every prep stock pool and its batch history. Packs already consumed by those batches are NOT restored — that consumption really happened. Pools still used by a Product recipe are kept. This can't be undone."
          onConfirm={resetPreparationLog}
          onClose={() => setResetModalOpen(false)}
          onReset={load}
        />
      )}
    </>
  );
}

/**
 * Reset loops over the same guarded DELETE each card already uses,
 * rather than adding a dedicated endpoint: a pool still referenced by a
 * Product recipe is refused server-side and simply stays, which is
 * exactly the behaviour wanted here.
 *
 * ponytail: N requests instead of one transaction. Fine at this app's
 * scale (tens of pools); make it an endpoint if it ever gets slow.
 */
async function resetPreparationLog(confirmationText: string): Promise<{ message: string }> {
  if (confirmationText.trim().toLowerCase() !== RESET_PHRASE) {
    throw new Error(`Type "${RESET_PHRASE}" exactly to confirm.`);
  }
  // Only pools with logged batches — a never-prepped Prep Item's pool
  // is master data, and deleting it would strip the recipe of the id
  // Product recipes reference.
  const all = await fetchLoggedPrepStock();
  let deleted = 0;
  let kept = 0;
  for (const item of all) {
    try {
      await deletePreparedIngredient(item.id);
      deleted++;
    } catch {
      kept++;
    }
  }
  return {
    message:
      kept > 0
        ? `Reset complete. ${deleted} prep stock item(s) removed; ${kept} kept because a Product recipe still uses them.`
        : `Reset complete. ${deleted} prep stock item(s) removed.`,
  };
}

function FilterPanel({
  categories,
  prepItems,
  initialFilters,
  onApply,
  onReset,
  onClose,
}: {
  categories: PrepCategory[];
  prepItems: PrepItem[];
  initialFilters: PrepLogFilterState;
  onApply: (f: PrepLogFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialFilters);
  const itemsInCategory = draft.prepCategoryId
    ? prepItems.filter((i) => i.prepCategoryId === draft.prepCategoryId)
    : prepItems;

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
          <p className="text-sm font-medium text-parang-text mb-2">Stock</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["IN", "In Stock"],
                ["OUT", "Out of Stock"],
              ] as [PrepLogFilterState["stockState"], string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() =>
                  setDraft((p) => ({ ...p, stockState: p.stockState === value ? "" : value }))
                }
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.stockState === value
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
          <span className="block text-sm font-medium text-parang-text mb-1.5">Prep Category</span>
          <select
            value={draft.prepCategoryId}
            onChange={(e) =>
              setDraft((p) => ({ ...p, prepCategoryId: e.target.value, prepItemId: "" }))
            }
            className="input"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-sm font-medium text-parang-text mb-1.5">Prep Item</span>
          <select
            value={draft.prepItemId}
            onChange={(e) => setDraft((p) => ({ ...p, prepItemId: e.target.value }))}
            className="input"
          >
            <option value="">All Prep Items</option>
            {itemsInCategory.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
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
