import { Fragment, useCallback, useEffect, useState } from "react";
import { Search, SlidersHorizontal, ChevronDown, ChevronUp } from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import Pagination from "../components/Pagination";
import ActivityLogFilterPanel from "../components/ActivityLogFilterPanel";
import { fetchActivityLog } from "../api/activityLog";
import { ActivityLogEntry, ActivityLogFilterState, EMPTY_ACTIVITY_LOG_FILTERS } from "../types/activityLog";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const PAGE_SIZE = 20;

const ACTION_BADGE_STYLES: Record<ActivityLogEntry["action"], string> = {
  CREATE: "bg-status-instockBg text-status-instock",
  UPDATE: "bg-amber-100 text-amber-800",
  DELETE: "bg-status-lowBg text-status-low",
};

const ACTION_LABELS: Record<ActivityLogEntry["action"], string> = {
  CREATE: "Dibuat",
  UPDATE: "Diubah",
  DELETE: "Dihapus",
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatValue(v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function countActiveFilters(filters: ActivityLogFilterState) {
  let count = 0;
  if (filters.entityType) count++;
  if (filters.action) count++;
  if (filters.from) count++;
  if (filters.to) count++;
  return count;
}

export default function ActivityLogPage({
  onNavigateTab,
}: {
  onNavigateTab: (page: DatabaseTab) => void;
}) {
  const [items, setItems] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState<ActivityLogFilterState>(EMPTY_ACTIVITY_LOG_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchActivityLog(debouncedSearch, page, PAGE_SIZE, filters);
      setItems(data.items);
      setTotalPages(data.pagination.totalPages || 1);
      setTotal(data.pagination.total);
    } catch (err) {
      console.error("Failed to load activity log:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  function applyFilters(next: ActivityLogFilterState) {
    setFilters(next);
    setFilterPanelOpen(false);
    setPage(1);
  }

  function resetFilters() {
    setFilters(EMPTY_ACTIVITY_LOG_FILTERS);
    setFilterPanelOpen(false);
    setPage(1);
  }

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const activeFilterCount = countActiveFilters(filters);

  return (
    <main className="page-main flex-1 min-w-0 animate-fade-in-up">
      <PageHeader>
        <TopBar
          breadcrumb={<>Main <span className="mx-1">›</span> Operations</>}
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
                placeholder="Cari item atau staf..."
                className="w-full text-sm outline-none bg-transparent"
              />
            </div>
          }
          filter={
            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterPanelOpen((o) => !o)}
                className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-accent-primary text-white text-[10px] font-bold">
                    {activeFilterCount}
                  </span>
                )}
              </button>
              {filterPanelOpen && (
                <ActivityLogFilterPanel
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
          <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Activity Log</h1>
        </div>
      </PageHeader>

      {loading && items.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading activity log...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-parang-subtle">No activity matches the current search or filters.</p>
      ) : (
        <>
          <div className="bg-white border border-parang-outline rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px] lg:min-w-0">
              <thead>
                <tr className="bg-gray-50 border-b border-parang-outline">
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Waktu</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Modul</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Item</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Aksi</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Oleh</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parang-outline">
                {items.map((entry) => {
                  const isExpanded = expanded.has(entry.id);
                  const hasChanges = Boolean(entry.changes && entry.changes.length > 0);
                  return (
                    <Fragment key={entry.id}>
                      <tr className="hover:bg-gray-50">
                        <td className="px-5 py-3 text-sm text-parang-neutral whitespace-nowrap">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="px-5 py-3 text-sm text-parang-neutral">{entry.entityType}</td>
                        <td className="px-5 py-3 text-sm font-medium text-parang-text max-w-[220px] truncate">
                          {entry.entityName || "—"}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ACTION_BADGE_STYLES[entry.action]}`}
                          >
                            {ACTION_LABELS[entry.action]}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-sm text-parang-neutral">{entry.actorName}</td>
                        <td className="px-5 py-3 text-right">
                          {hasChanges ? (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(entry.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-accent-primary hover:text-accent-primaryDeep"
                            >
                              {isExpanded ? "Sembunyikan" : "Lihat Detail"}
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          ) : (
                            <span className="text-xs text-parang-subtle">—</span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && hasChanges && (
                        <tr className="bg-gray-50/60">
                          <td colSpan={6} className="px-5 py-3">
                            <div className="space-y-1.5">
                              {entry.changes!.map((c, i) => (
                                <div key={i} className="flex items-center gap-2 text-sm font-mono">
                                  <span className="text-parang-subtle min-w-[160px]">{c.field}</span>
                                  <span className="text-parang-text">{formatValue(c.from)}</span>
                                  <span className="text-parang-subtle">→</span>
                                  <span className="text-parang-text font-semibold">{formatValue(c.to)}</span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>

          <div className="mt-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              onChange={setPage}
              summary={`Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`}
            />
          </div>
        </>
      )}
    </main>
  );
}
