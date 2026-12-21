import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Period } from "../../api/portal";

/** Frame for the management views: wide, for a laptop, still usable on a phone. */
export function ManagePage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="page-main min-w-0 flex-1">
      <div className="mx-auto max-w-6xl space-y-6 pb-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-parang-divider pb-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">Manajemen Operasional</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-parang-text">{title}</h1>
            <p className="mt-1 text-pretty text-sm text-parang-muted">{subtitle}</p>
          </div>
          {actions}
        </header>
        {children}
      </div>
    </main>
  );
}

export function Panel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-parang-text">{title}</h2>
        {note && <p className="text-sm text-parang-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

// ---- Period ----

const JAKARTA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });
const toDay = (date: Date) => JAKARTA_DAY.format(date);
const shiftDays = (day: string, days: number) =>
  toDay(new Date(new Date(`${day}T12:00:00+07:00`).getTime() + days * 24 * 60 * 60 * 1000));

const PRESETS = {
  today: "Hari ini",
  week: "7 hari terakhir",
  month30: "30 hari terakhir",
  thisMonth: "Bulan ini",
  lastMonth: "Bulan lalu",
} as const;

export type PresetKey = keyof typeof PRESETS;

export function periodFor(preset: PresetKey, now = new Date()): Period {
  const today = toDay(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week":
      return { from: shiftDays(today, -6), to: today };
    case "month30":
      return { from: shiftDays(today, -29), to: today };
    case "thisMonth":
      return { from: monthStart, to: today };
    case "lastMonth": {
      const lastDay = shiftDays(monthStart, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
  }
}

const DAY_LABEL = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const describePeriod = ({ from, to }: Period) => {
  const label = (day: string) => DAY_LABEL.format(new Date(`${day}T00:00:00Z`));
  return from === to ? label(from) : `${label(from)} – ${label(to)}`;
};

/** True when an ISO time falls on one of the period's Jakarta days. */
export const isInPeriod = (iso: string, { from, to }: Period) => {
  const day = toDay(new Date(iso));
  return day >= from && day <= to;
};

export function usePeriod(initial: PresetKey = "thisMonth") {
  const [preset, setPreset] = useState<PresetKey>(initial);
  const period = useMemo(() => periodFor(preset), [preset]);
  return { preset, setPreset, period };
}

export function PeriodSelect({ value, onChange }: { value: PresetKey; onChange: (value: PresetKey) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle">
        Periode
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as PresetKey)}
        className="input mt-1 min-w-[180px] bg-white"
      >
        {Object.entries(PRESETS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- Figures ----

export function StatGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</dl>;
}

export function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "warning";
}) {
  return (
    <div className="rounded-lg border border-parang-divider bg-white px-4 py-3">
      <dt className="text-xs text-parang-subtle">{label}</dt>
      <dd
        className={`mt-1 font-mono text-lg font-bold tabular-nums ${
          tone === "warning" ? "text-amber-700" : "text-parang-text"
        }`}
      >
        {value}
      </dd>
      {note && <dd className="mt-0.5 text-xs text-parang-subtle">{note}</dd>}
    </div>
  );
}

// ---- Table ----

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => React.ReactNode;
  /** Present when the column can be sorted. */
  sortValue?: (row: T) => string | number;
  align?: "right";
  width?: string;
}

export interface StatusFilter<T> {
  value: string;
  label: string;
  matches: (row: T) => boolean;
}

const PAGE_SIZE = 15;

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  searchText,
  searchPlaceholder,
  statuses,
  initialSort,
  onOpen,
  emptyText,
}: {
  rows: T[];
  columns: Column<T>[];
  searchText: (row: T) => string;
  searchPlaceholder: string;
  statuses: StatusFilter<T>[];
  initialSort: { key: string; descending: boolean };
  onOpen: (row: T) => void;
  emptyText: string;
}) {
  const searchId = useId();
  const statusId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(0);

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const filter = statuses.find((s) => s.value === status);
    const kept = rows.filter((row) => {
      if (filter && !filter.matches(row)) return false;
      const text = searchText(row).toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return kept;
    const value = column.sortValue;
    return [...kept].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "id");
      return sort.descending ? -order : order;
    });
  }, [rows, columns, query, status, sort, statuses, searchText]);

  useEffect(() => setPage(0), [query, status, rows]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const first = visible.length === 0 ? 0 : current * PAGE_SIZE + 1;

  function toggleSort(key: string) {
    setSort((s) => (s.key === key ? { key, descending: !s.descending } : { key, descending: false }));
  }

  return (
    <div className="overflow-hidden rounded-lg border border-parang-outline/30 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-parang-divider px-3.5 py-3">
        <label htmlFor={searchId} className="sr-only">
          Cari
        </label>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-parang-subtle" />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="input pl-9"
          />
        </div>
        <label htmlFor={statusId} className="sr-only">
          Status
        </label>
        <select
          id={statusId}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="input w-auto min-w-[180px] bg-white"
        >
          <option value="">Semua status</option>
          {statuses.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed text-sm">
          <thead>
            <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
              {columns.map((column) => {
                const isSorted = sort.key === column.key;
                const Icon = !isSorted ? ArrowUpDown : sort.descending ? ArrowDown : ArrowUp;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    style={column.width ? { width: column.width } : undefined}
                    aria-sort={isSorted ? (sort.descending ? "descending" : "ascending") : undefined}
                    className={`px-3.5 py-2 font-semibold ${column.align === "right" ? "text-right" : ""}`}
                  >
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-parang-text ${
                          isSorted ? "text-parang-text" : ""
                        }`}
                      >
                        {column.label}
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr
                key={row.id}
                tabIndex={0}
                onClick={() => onOpen(row)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpen(row);
                  }
                }}
                className="cursor-pointer border-t border-parang-divider hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`truncate px-3.5 py-2.5 text-parang-text ${
                      column.align === "right" ? "text-right tabular-nums" : ""
                    }`}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p className="px-3.5 py-8 text-center text-sm text-parang-muted">{emptyText}</p>}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-parang-divider px-3.5 py-2.5 text-sm text-parang-muted">
        <span className="tabular-nums">
          {first}–{first === 0 ? 0 : first + shown.length - 1} dari {visible.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPage(current - 1)}
            disabled={current === 0}
            aria-label="Halaman sebelumnya"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-parang-outline/40 hover:bg-gray-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 tabular-nums">
            {current + 1} / {pages}
          </span>
          <button
            type="button"
            onClick={() => setPage(current + 1)}
            disabled={current >= pages - 1}
            aria-label="Halaman berikutnya"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-parang-outline/40 hover:bg-gray-50 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Detail ----

/** Side panel over the table; Esc or the backdrop closes it. */
export function DetailDrawer({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-parang-divider px-5 py-4">
          <div className="min-w-0">
            <p className="font-mono text-xs text-parang-subtle">{subtitle}</p>
            <h2 id={titleId} className="mt-0.5 truncate text-lg font-semibold text-parang-text">
              {title}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
