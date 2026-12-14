import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Plus,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  LogIn,
  LogOut,
} from "lucide-react";
import TopBar, { TopBarPortal } from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import NewStaffModal from "../components/NewStaffModal";
import StaffCard from "../components/StaffCard";
import StaffDetailModal from "../components/StaffDetailModal";
import StaffFilterPanel from "../components/StaffFilterPanel";
import CheckInOutModal from "../components/CheckInOutModal";
import TodayStatusCard from "../components/TodayStatusCard";
import AttendanceFilterPanel from "../components/AttendanceFilterPanel";
import { fetchStaff } from "../api/staff";
import { fetchAttendanceLogs, fetchTodayStatus } from "../api/attendance";
import { EMPTY_STAFF_FILTERS, Staff, StaffFilters } from "../types/staff";
import {
  AttendanceFilters,
  AttendanceLog,
  EMPTY_ATTENDANCE_FILTERS,
  SHIFT_LABELS,
  TodayStatus,
} from "../types/attendance";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";
import { useAuth } from "../context/AuthContext";

type LocalTab = "roster" | "history";
const ROSTER_PAGE_SIZE = 100; // reference screenshot shows an un-paginated grid
const HISTORY_PAGE_SIZE = 5;

function formatDateLabel(iso: string) {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }),
    weekday: d.toLocaleDateString("en-US", { weekday: "long" }),
  };
}

function formatClockTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function formatTotalHours(minutes: number | null) {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

interface TeamAttendancePageProps {
  /** Which of the two sidebar leaves ("Staff" / "Attendance") this
   * page was opened as — same initialTab convention as
   * RawIngredientsPage's three Master Data leaves. Deliberately NOT a
   * useState initializer: App.tsx keeps this page mounted across both
   * leaves, so a sidebar click from Attendance back to Staff only ever
   * changes this PROP, not a fresh mount — a useState initializer
   * would ignore that later prop change and the page would look stuck
   * on whichever tab loaded first. */
  initialTab?: LocalTab;
  onNavigateTab: (page: DatabaseTab) => void;
}

export default function TeamAttendancePage({
  initialTab = "roster",
  onNavigateTab,
}: TeamAttendancePageProps) {
  const localTab = initialTab;
  // Adding staff is the owner's job (POST /api/staff answers 403 otherwise).
  const canAddStaff = useAuth().user?.role === "OWNER";
  const [addStaffModalOpen, setAddStaffModalOpen] = useState(false);
  const [rosterRefreshSignal, setRosterRefreshSignal] = useState(0);
  // Portal targets for whichever tab is active's own existing search
  // box / filter button+panel — see TopBar.tsx's own comment. The
  // search/filter STATE stays inside RosterTab/HistoryTab exactly as
  // before; only where their already-working JSX renders moves.
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const [filterSlot, setFilterSlot] = useState<HTMLDivElement | null>(null);

  return (
    <>
      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span>{" "}
                {localTab === "roster" ? "Staff" : "Attendance"}
              </>
            }
            onSearchSlot={setSearchSlot}
            onFilterSlot={setFilterSlot}
          />

          {/* Each leaf is its own page now — Staff and Attendance are
              separate sidebar entries, so there's no tab bar to switch
              between them here. */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">
              {localTab === "roster" ? "Team Parang" : "Attendance History"}
            </h1>
            {localTab === "roster" && canAddStaff && (
              <button
                onClick={() => setAddStaffModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                Add Staff
              </button>
            )}
          </div>

          {/* Divider between header and content, same convention the
              other standalone pages use. */}
        </PageHeader>

        {localTab === "roster" ? (
          <RosterTab refreshSignal={rosterRefreshSignal} searchSlot={searchSlot} filterSlot={filterSlot} />
        ) : (
          <HistoryTab searchSlot={searchSlot} filterSlot={filterSlot} />
        )}
      </main>

      {addStaffModalOpen && (
        <NewStaffModal
          onClose={() => setAddStaffModalOpen(false)}
          onSaved={() => setRosterRefreshSignal((s) => s + 1)}
        />
      )}
    </>
  );
}

// ============================================================
// Team Parang roster tab
// ============================================================

function RosterTab({
  refreshSignal,
  searchSlot,
  filterSlot,
}: {
  refreshSignal: number;
  searchSlot: HTMLDivElement | null;
  filterSlot: HTMLDivElement | null;
}) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [filters, setFilters] = useState<StaffFilters>(EMPTY_STAFF_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [viewingStaff, setViewingStaff] = useState<Staff | null>(null);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchStaff(debouncedSearch, filters, 1, ROSTER_PAGE_SIZE);
      setStaff(data.items);
    } catch (err) {
      console.error("Failed to load staff:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  // Reload whenever a staff member is added via the header's "Add
  // Staff" button (that modal now lives one level up, alongside the
  // title, per the merged layout).
  useEffect(() => {
    if (refreshSignal > 0) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  return (
    <>
      <TopBarPortal slot={searchSlot}>
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
          <Search className="w-4 h-4 text-parang-subtle" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full text-sm outline-none placeholder:text-parang-subtle bg-transparent"
          />
        </div>
      </TopBarPortal>

      <TopBarPortal slot={filterSlot}>
        <button
          onClick={() => setFilterPanelOpen((v) => !v)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
        >
          <SlidersHorizontal className="w-4 h-4" />
          Filters
          {activeFilterCount > 0 && (
            <span className="w-5 h-5 rounded-full bg-accent-primary text-white text-xs flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </button>
        {filterPanelOpen && (
          <StaffFilterPanel
            initialFilters={filters}
            onApply={(f) => {
              setFilters(f);
              setFilterPanelOpen(false);
            }}
            onReset={() => {
              setFilters(EMPTY_STAFF_FILTERS);
              setFilterPanelOpen(false);
            }}
            onClose={() => setFilterPanelOpen(false)}
          />
        )}
      </TopBarPortal>

      {loading && staff.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading team...</p>
      ) : staff.length === 0 ? (
        <p className="text-sm text-parang-subtle">No staff found.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {staff.map((s) => (
            <StaffCard key={s.id} staff={s} onView={setViewingStaff} />
          ))}
        </div>
      )}

      {viewingStaff && !editingStaff && (
        <StaffDetailModal
          staff={viewingStaff}
          onClose={() => setViewingStaff(null)}
          onEdit={setEditingStaff}
          onDeleted={load}
        />
      )}

      {editingStaff && (
        <NewStaffModal
          staff={editingStaff}
          onClose={() => setEditingStaff(null)}
          onSaved={(saved) => {
            // Return to the details view showing the fresh data.
            setViewingStaff(saved);
            load();
          }}
        />
      )}
    </>
  );
}

// ============================================================
// Attendance History tab
// ============================================================

function HistoryTab({
  searchSlot,
  filterSlot,
}: {
  searchSlot: HTMLDivElement | null;
  filterSlot: HTMLDivElement | null;
}) {
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [filters, setFilters] = useState<AttendanceFilters>(EMPTY_ATTENDANCE_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [todayStatus, setTodayStatus] = useState<TodayStatus | null>(null);
  const [checkModal, setCheckModal] = useState<"check-in" | "check-out" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAttendanceLogs(debouncedSearch, filters, page, HISTORY_PAGE_SIZE);
      setLogs(data.items);
      setTotalPages(data.pagination.totalPages || 1);
      setTotal(data.pagination.total);
    } catch (err) {
      console.error("Failed to load attendance logs:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, filters, page]);

  const loadTodayStatus = useCallback(async () => {
    try {
      const status = await fetchTodayStatus();
      setTodayStatus(status);
    } catch (err) {
      console.error("Failed to load today's status:", err);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);


  useRefreshOnShow(loadLogs);

  useEffect(() => {
    loadTodayStatus();
  }, [loadTodayStatus]);

  useRefreshOnShow(loadTodayStatus);

  function handleDone(message: string) {
    setToast(message);
    setPage(1);
    loadLogs();
    loadTodayStatus();
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        {/* Log Attendance */}
        <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
            Current Action
          </p>
          <h2 className="text-2xl font-bold text-parang-text mb-1">Log Attendance</h2>
          <p className="text-sm text-parang-subtle mb-4">
            Absen tercatat atas nama akun yang sedang masuk.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setCheckModal("check-in")}
              className="flex min-h-[56px] items-center gap-3 px-4 py-3 rounded-lg bg-accent-primary text-white hover:bg-accent-primaryDeep"
            >
              <LogIn className="w-5 h-5" />
              <span className="text-left">
                <span className="block text-sm font-semibold">Check In</span>
                <span className="block text-xs text-white/70">Start shift</span>
              </span>
            </button>
            <button
              onClick={() => setCheckModal("check-out")}
              className="flex min-h-[56px] items-center gap-3 px-4 py-3 rounded-lg border border-parang-outline text-parang-text hover:bg-gray-50"
            >
              <LogOut className="w-5 h-5" />
              <span className="text-left">
                <span className="block text-sm font-semibold">Check Out</span>
                <span className="block text-xs text-parang-subtle">End shift</span>
              </span>
            </button>
          </div>
        </div>

        <TodayStatusCard status={todayStatus} />
      </div>

      {toast && (
        <p className="text-sm text-parang-text bg-info-container rounded-md px-4 py-2.5 mb-4">
          {toast}
        </p>
      )}

      {/* Attendance Logs */}
      <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4">
          <h2 className="font-semibold text-parang-text">Attendance Logs</h2>
        </div>

        <TopBarPortal slot={searchSlot}>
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
        </TopBarPortal>

        <TopBarPortal slot={filterSlot}>
          <button
            onClick={() => setFilterPanelOpen((v) => !v)}
            className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {activeFilterCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-accent-primary text-white text-xs flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
          {filterPanelOpen && (
            <AttendanceFilterPanel
              initialFilters={filters}
              onApply={(f) => {
                setFilters(f);
                setPage(1);
                setFilterPanelOpen(false);
              }}
              onReset={() => {
                setFilters(EMPTY_ATTENDANCE_FILTERS);
                setPage(1);
                setFilterPanelOpen(false);
              }}
              onClose={() => setFilterPanelOpen(false)}
            />
          )}
        </TopBarPortal>

        {/* Seven columns don't fit a phone: scroll sideways below lg. */}
        <div className="overflow-x-auto">
        <div className="min-w-[760px] lg:min-w-0">
        <div className="grid grid-cols-[1.1fr_1fr_0.9fr_0.8fr_0.8fr_0.9fr_0.9fr] gap-4 px-6 py-2 bg-info-container/40 text-[11px] font-semibold uppercase tracking-wide text-parang-subtle">
          <span>Date</span>
          <span>Staff</span>
          <span>Shift</span>
          <span>Clock In</span>
          <span>Clock Out</span>
          <span>Total Hours</span>
          <span>Status</span>
        </div>

        {loading && logs.length === 0 ? (
          <p className="text-sm text-parang-subtle px-6 py-6">Loading logs...</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-parang-subtle px-6 py-6">No attendance logs found.</p>
        ) : (
          logs.map((log, idx) => {
            const { date, weekday } = formatDateLabel(log.clockIn);
            return (
              <div
                key={log.id}
                className={`grid grid-cols-[1.1fr_1fr_0.9fr_0.8fr_0.8fr_0.9fr_0.9fr] gap-4 items-center px-6 py-2.5 ${
                  idx !== logs.length - 1 ? "border-b border-parang-divider" : ""
                }`}
              >
                <span>
                  <span className="block font-semibold text-parang-text">{date}</span>
                  <span className="block text-xs text-parang-subtle">{weekday}</span>
                </span>
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-gray-100 text-parang-text text-[10px] font-bold flex items-center justify-center shrink-0">
                    {log.staffName
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase())
                      .join("")}
                  </span>
                  <span className="text-sm text-parang-text truncate">{log.staffName}</span>
                </span>
                <span>
                  <span className="text-xs font-medium px-2 py-1 rounded-full bg-gray-100 text-parang-text">
                    {SHIFT_LABELS[log.shift].toUpperCase()}
                  </span>
                </span>
                <span className="text-sm text-parang-text font-mono">
                  {formatClockTime(log.clockIn)}
                </span>
                <span className="text-sm text-parang-text font-mono">
                  {formatClockTime(log.clockOut)}
                </span>
                <span className="text-sm text-parang-text font-mono">
                  {formatTotalHours(log.totalMinutes)}
                </span>
                <span>
                  {log.status === "ON_TIME" ? (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-status-instockBg text-status-instock">
                      ON TIME
                    </span>
                  ) : (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                      LATE ({log.lateMinutes}m)
                    </span>
                  )}
                </span>
              </div>
            );
          })
        )}
        </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider">
          <p className="text-sm text-parang-subtle font-mono">
            Showing {logs.length} of {total} sessions
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {checkModal && (
        <CheckInOutModal
          mode={checkModal}
          onClose={() => setCheckModal(null)}
          onDone={handleDone}
        />
      )}
    </>
  );
}
