import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal, Plus, RotateCcw } from "lucide-react";
import Sidebar from "../components/Sidebar";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import ExportMenu from "../components/ExportMenu";
import ResetConfirmModal from "../components/ResetConfirmModal";
import PrepLogCard from "../components/prepLog/PrepLogCard";
import AddPrepLogModal from "../components/prepLog/AddPrepLogModal";
import PrepLogDetailsModal from "../components/prepLog/PrepLogDetailsModal";
import { deletePreparedIngredient, fetchLoggedPrepStock } from "../api/preparedIngredients";
import { fetchActivePrepCategories, fetchAllPrepItems } from "../api/prep";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import { PreparedIngredient } from "../types/preparedIngredient";
import { EMPTY_PREP_LOG_FILTERS, PrepLogFilterState } from "../types/prepLog";
import { PrepCategory } from "../types/category";
import { PrepItem } from "../types/prepItem";
import { DatabaseTab } from "../types/navigation";

const RESET_PHRASE = "confirm reset preparation log";

/** This year and the four before it — prep history doesn't reach
 * further back than the app has existed. */
const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** 4 fixed "batches" (weeks) per month regardless of its actual length
 * — days 22 onward (including any 29th–31st) all fall into Batch 4, so
 * there are always exactly 4 selectable batches rather than a variable
 * 4 or 5. */
const BATCHES = [
  { id: 1, label: "Batch 1 (Week 1)", startDay: 1, endDay: 7 },
  { id: 2, label: "Batch 2 (Week 2)", startDay: 8, endDay: 14 },
  { id: 3, label: "Batch 3 (Week 3)", startDay: 15, endDay: 21 },
  { id: 4, label: "Batch 4 (Week 4)", startDay: 22, endDay: 31 },
];

/** Inclusive day-of-month window for the current Year/Month/Batch
 * selection — null when no month is picked (show everything). */
function periodRange(year: number, month: number | "", batch: number | "") {
  if (month === "") return null;
  const b = batch === "" ? null : BATCHES.find((x) => x.id === batch)!;
  const from = new Date(year, month, b ? b.startDay : 1, 0, 0, 0, 0);
  const to = b
    ? new Date(year, month, Math.min(b.endDay, new Date(year, month + 1, 0).getDate()), 23, 59, 59, 999)
    : new Date(year, month + 1, 0, 23, 59, 59, 999);
  return { from, to };
}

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

  // Year/Month/Batch bar — narrows the cards to pools last topped up
  // inside that window. Month/batch both start empty ("all"), so the
  // page opens showing everything rather than silently hiding whatever
  // wasn't prepped this week.
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState<number | "">("");
  const [batch, setBatch] = useState<number | "">("");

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

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetchActivePrepCategories().then(setCategories).catch(() => {});
    fetchAllPrepItems().then(setPrepItems).catch(() => {});
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const range = periodRange(year, month, batch);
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
      if (range) {
        // Never prepped at all can't fall inside any period.
        if (!item.lastLoggedAt) return false;
        const at = new Date(item.lastLoggedAt);
        if (at < range.from || at > range.to) return false;
      }
      return true;
    });
  }, [items, search, filters, year, month, batch]);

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
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar activePage="preparation-log" onNavigate={onNavigateTab} />

      <main className="flex-1 min-w-0 px-10 py-8 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Inventory
              </>
            }
            search={
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white w-64">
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

          <div className="flex items-center justify-between mb-6">
            <h1 className="text-3xl font-bold text-parang-text">Preparation Log</h1>
            <div className="flex items-center gap-3">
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
              onChange={(e) => setYear(Number(e.target.value))}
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
                // A batch without a month means nothing.
                if (e.target.value === "") setBatch("");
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
              {BATCHES.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={month === ""}
                  onClick={() => setBatch((prev) => (prev === b.id ? "" : b.id))}
                  title={month === "" ? "Pick a month first" : undefined}
                  className={`px-4 py-2 rounded-md border text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                    batch === b.id
                      ? "bg-accent-primary text-white border-accent-primary"
                      : "bg-white border-parang-outline text-parang-text hover:bg-gray-50"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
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

      {modalOpen && <AddPrepLogModal onClose={() => setModalOpen(false)} onSaved={load} />}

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
    </div>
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
    <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5">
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
