import { useEffect, useMemo, useState } from "react";
import { Search, ArrowUpCircle, ArrowDownCircle, Scale, Boxes } from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import ExportMenu from "../components/ExportMenu";
import KPICard from "../components/KPICard";
import ChartCard from "../components/ChartCard";
import SimpleDonutChart from "../components/charts/SimpleDonutChart";
import { DatabaseTab } from "../types/navigation";
import { LedgerCategory, LedgerRow, MovementSummary } from "../types/ingredientMovement";
import { fetchMovementLedger, fetchMovementSummary } from "../api/ingredientMovement";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const PAGE_SIZE = 20;

const CATEGORY_OPTIONS: { value: LedgerCategory | ""; label: string }[] = [
  { value: "", label: "All Types" },
  { value: "PURCHASE", label: "Purchases" },
  { value: "SALE", label: "Sales" },
  { value: "WASTE", label: "Waste" },
  { value: "USAGE_INTERNAL", label: "Internal Usage" },
  { value: "CALIBRATION", label: "Calibration" },
  { value: "STOCK_ADJUSTMENT", label: "Stock Adjustment" },
];

const TYPE_LABELS: Record<LedgerCategory, string> = {
  PURCHASE: "Purchase",
  SALE: "Sale",
  WASTE: "Waste",
  USAGE_INTERNAL: "Internal Usage",
  CALIBRATION: "Calibration",
  STOCK_ADJUSTMENT: "Stock Adjustment",
};

const EXPORT_TYPE_LABELS: Record<LedgerCategory, string> = {
  PURCHASE: "Pembelian",
  SALE: "HPP penjualan",
  WASTE: "Waste",
  USAGE_INTERNAL: "Pemakaian internal",
  CALIBRATION: "Kalibrasi",
  STOCK_ADJUSTMENT: "Penyesuaian stok",
};

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Tanggal", key: "date", kind: "date" },
  { header: "Nama", key: "itemName" },
  { header: "Jenis", key: "type" },
  { header: "Jumlah", key: "quantity", kind: "number" },
  { header: "Satuan", key: "unit" },
  { header: "Nilai (Rp)", key: "amount", kind: "rupiah" },
  { header: "Catatan", key: "note" },
  { header: "Dicatat oleh", key: "recordedBy" },
];

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(amount);
}

function dateRangeFor(year: number, month: number | "") {
  const start = month === "" ? new Date(year, 0, 1) : new Date(year, month, 1);
  const end = month === "" ? new Date(year, 11, 31) : new Date(year, month + 1, 0);
  // Not toISOString: midnight in Jakarta is still the day before in UTC.
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { startDate: toIso(start), endDate: toIso(end) };
}

/** "2026-12-01" to "1 Desember 2026". */
function dayLabel(day: string) {
  return new Date(day).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function toExportRow(row: LedgerRow) {
  return {
    date: row.date,
    itemName: row.itemName,
    type: EXPORT_TYPE_LABELS[row.type],
    quantity: row.quantity,
    unit: row.unit ?? (row.quantity != null ? "pcs" : ""),
    amount: row.amount,
    note: row.note || "",
    recordedBy: row.recordedBy || "",
  };
}

export default function IngredientMovementReportPage({
  onNavigateTab,
}: {
  onNavigateTab: (page: DatabaseTab) => void;
}) {
  void onNavigateTab;

  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState<number | "">(new Date().getMonth());
  const [category, setCategory] = useState<LedgerCategory | "">("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  const [summary, setSummary] = useState<MovementSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  useRefreshOnShow(() => setRefreshToken((n) => n + 1));

  const { startDate, endDate } = useMemo(() => dateRangeFor(year, month), [year, month]);

  useEffect(() => {
    let cancelled = false;
    setSummaryLoading(true);
    fetchMovementSummary(startDate, endDate)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err) => console.error("Failed to load ingredient movement summary:", err))
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, refreshToken]);

  useEffect(() => {
    setPage(1);
  }, [startDate, endDate, category, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLedgerLoading(true);
    fetchMovementLedger({
      startDate,
      endDate,
      category: category || undefined,
      search: debouncedSearch || undefined,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((data) => {
        if (!cancelled) {
          setRows(data.rows);
          setTotal(data.total);
        }
      })
      .catch((err) => console.error("Failed to load ingredient movement ledger:", err))
      .finally(() => {
        if (!cancelled) setLedgerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, category, debouncedSearch, page, refreshToken]);

  const summaryLines = summary
    ? [
        { label: "Periode", value: `${dayLabel(startDate)} s.d. ${dayLabel(endDate)}` },
        { label: "Pembelian", value: summary.totalPemasukan },
        { label: "Pemakaian (HPP, waste, internal, kalibrasi)", value: summary.totalPengeluaran },
        { label: "Pembelian dikurangi pemakaian", value: summary.net },
        { label: "Penyesuaian stok (bersih)", value: summary.stockAdjustment.net },
        { label: "Nilai stok saat laporan dibuat", value: summary.endingStockValue },
      ]
    : undefined;

  async function loadAllFilteredRows(): Promise<LedgerRow[]> {
    const all: LedgerRow[] = [];
    // The server gives at most 1,000 rows at a time.
    for (let page = 1; ; page++) {
      const data = await fetchMovementLedger({
        startDate,
        endDate,
        category: category || undefined,
        search: search || undefined,
        page,
        pageSize: 1000,
      });
      all.push(...data.rows);
      if (data.rows.length === 0 || all.length >= data.total) return all;
    }
  }

  async function handleExportExcel() {
    const allRows = await loadAllFilteredRows();
    exportToExcel(
      "ingredient-movement-report",
      "Pergerakan Bahan",
      EXPORT_COLUMNS,
      allRows.map(toExportRow),
      summaryLines
    );
  }

  async function handleExportPdf() {
    const allRows = await loadAllFilteredRows();
    exportToPdf(
      "ingredient-movement-report",
      "Laporan Pergerakan Bahan",
      EXPORT_COLUMNS,
      allRows.map(toExportRow),
      summaryLines
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="page-main flex-1 min-w-0 animate-fade-in-up">
      <PageHeader>
        <TopBar
          breadcrumb={
            <>
              Main <span className="mx-1">›</span> Ingredient Movement Report
            </>
          }
          search={
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-parang-subtle shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item/note..."
                className="w-full text-sm outline-none bg-transparent"
              />
            </div>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Ingredient Movement Report</h1>
          <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} disabled={!summary} />
        </div>
      </PageHeader>

      <div className="flex flex-wrap items-end gap-6 bg-info-container rounded-lg px-5 py-4 mb-6">
        <label className="block">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">Year</span>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="input bg-white w-28">
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">Month</span>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value === "" ? "" : Number(e.target.value))}
            className="input bg-white w-36"
          >
            <option value="">All months</option>
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx}>{name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">Movement Type</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as LedgerCategory | "")}
            className="input bg-white w-52"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
      </div>

      {summaryLoading && !summary ? (
        <p className="text-sm text-parang-subtle mb-6">Loading summary...</p>
      ) : summary ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-3">
            <KPICard
              icon={<ArrowUpCircle className="h-4 w-4" />}
              label="Total Inflow"
              value={formatCurrency(summary.totalPemasukan)}
            />
            <KPICard
              icon={<ArrowDownCircle className="h-4 w-4" />}
              label="Total Outflow"
              value={formatCurrency(summary.totalPengeluaran)}
            />
            <KPICard
              icon={<Scale className="h-4 w-4" />}
              label="Net"
              labelColorClassName={summary.net >= 0 ? "text-emerald-600" : "text-status-error"}
              value={formatCurrency(summary.net)}
            />
            <KPICard
              icon={<Boxes className="h-4 w-4" />}
              label="Ending Stock Value"
              value={formatCurrency(summary.endingStockValue)}
            />
          </div>

          <p className="text-sm text-parang-subtle mb-6">
            Stock adjustments (stock count) this period:{" "}
            <span className="font-medium text-parang-text">{formatCurrency(summary.stockAdjustment.net)}</span>{" "}
            (up {formatCurrency(summary.stockAdjustment.up)}, down {formatCurrency(summary.stockAdjustment.down)}) —
            not included in Total Inflow/Outflow above.
          </p>

          <ChartCard
            title="Outflow Breakdown"
            subtitle="Where ingredient cost went this period"
          >
            <SimpleDonutChart
              segments={summary.breakdown.map((b) => ({ label: b.label, value: b.value, percent: b.percent }))}
              formatValue={formatCurrency}
            />
          </ChartCard>
        </>
      ) : null}

      <h2 className="text-lg font-semibold text-parang-text mt-8 mb-3">Movement History</h2>

      {ledgerLoading && rows.length === 0 ? (
        <p className="text-sm text-parang-subtle">Loading ledger...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-parang-subtle">No records match the current search or filters.</p>
      ) : (
        <div className="bg-white border border-parang-outline rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px] lg:min-w-0">
            <thead>
              <tr className="bg-gray-50 border-b border-parang-outline">
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Date</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Item</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Type</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Qty</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Amount</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Note</th>
                <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parang-outline">
              {rows.map((row) => (
                <tr key={`${row.type}-${row.id}`} className="hover:bg-gray-50">
                  <td className="px-5 py-3 text-sm text-parang-neutral">
                    {new Date(row.date).toLocaleDateString("en-GB")}
                  </td>
                  <td className="px-5 py-3 text-sm font-medium text-parang-text">{row.itemName}</td>
                  <td className="px-5 py-3 text-sm text-parang-neutral">{TYPE_LABELS[row.type]}</td>
                  <td className="px-5 py-3 text-sm text-parang-neutral">
                    {row.quantity != null ? `${row.quantity} ${row.unit ?? ""}`.trim() : "—"}
                  </td>
                  <td
                    className={`px-5 py-3 text-sm font-medium ${
                      row.type === "PURCHASE"
                        ? "text-emerald-600"
                        : row.type === "STOCK_ADJUSTMENT"
                        ? row.amount >= 0
                          ? "text-emerald-600"
                          : "text-status-error"
                        : "text-status-error"
                    }`}
                  >
                    {formatCurrency(row.amount)}
                  </td>
                  <td className="px-5 py-3 text-sm text-parang-neutral max-w-[240px] truncate">{row.note || "—"}</td>
                  <td className="px-5 py-3 text-sm text-parang-neutral">{row.recordedBy || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-parang-outline text-sm text-parang-subtle">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-md border border-parang-outline disabled:opacity-40"
              >
                Prev
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-md border border-parang-outline disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
