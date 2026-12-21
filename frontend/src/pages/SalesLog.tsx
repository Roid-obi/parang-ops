import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  Upload,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Wallet,
  PieChart,
  Package,
  AlertTriangle,
} from "lucide-react";
import TopBar from "../components/TopBar";
import ImportSalesModal from "../components/ImportSalesModal";
import MapProductModal from "../components/MapProductModal";
import SalesRowDetailModal from "../components/SalesRowDetailModal";
import ExportMenu from "../components/ExportMenu";
import SimpleAreaChart from "../components/charts/SimpleAreaChart";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  fetchSalesImports,
  fetchSalesImportById,
  deleteSalesImport,
  isRunchiseImport,
  postPendingSales,
} from "../api/salesImports";
import { SalesImportDetail, SalesImportRow, SalesImportSummary } from "../types/salesImport";
import StockPostingBanner from "../components/StockPostingBanner";
import { DatabaseTab } from "../types/navigation";
import { formatPeriodLabel } from "../utils/periodLabel";
import { useRefreshOnShow } from "../context/PageActivityContext";

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** Rupiah in abbreviated Indonesian units — "Rp 25 rb", "Rp 108,5 rb",
 * "Rp 1,25 jt", "Rp 15 jt". Display only: everything that sorts,
 * totals, or exports keeps using the raw number.
 *
 * `maximumFractionDigits: 2` rather than 1 so 1.250.000 reads
 * "Rp 1,25 jt" instead of rounding to "Rp 1,3 jt"; id-ID drops
 * trailing zeros on its own, so round values stay clean ("Rp 15 jt",
 * not "Rp 15,00 jt"). */
function formatCompactRupiah(value: number) {
  const abbreviate = (divisor: number, unit: string) =>
    `Rp ${(value / divisor).toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${unit}`;
  if (Math.abs(value) >= 1_000_000) return abbreviate(1_000_000, "jt");
  if (Math.abs(value) >= 1_000) return abbreviate(1_000, "rb");
  return formatRupiah(value);
}

function formatPercent(v: number) {
  return `${(v * 100).toFixed(1)}%`;
}

/** Always both dates: "December 2026" would hide that a week is missing. */
function formatExactPeriod(startIso: string, endIso: string) {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });
  return `${fmt(startIso)} s.d. ${fmt(endIso)}`;
}

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Produk", key: "produk" },
  { header: "Kategori", key: "kategori" },
  { header: "Jumlah Terjual (pcs)", key: "qtyPcs", kind: "number", total: true },
  { header: "Jumlah Terjual (%)", key: "qtyPercent", kind: "percent" },
  { header: "Penjualan (Rp)", key: "salesRp", kind: "rupiah", total: true },
  { header: "Penjualan (%)", key: "salesPercent", kind: "percent" },
  { header: "HPP (Rp)", key: "hpp", kind: "rupiah", total: true },
  { header: "Jumlah Refund (pcs)", key: "refundPcs", kind: "number", total: true },
  { header: "Jumlah Refund (Rp)", key: "refundRp", kind: "rupiah", total: true },
  { header: "Laba Kotor (Rp)", key: "grossProfit", kind: "rupiah", total: true },
];

function toExportRow(r: SalesImportRow) {
  return {
    produk: r.productName,
    kategori: r.productCategory || r.category || "—",
    qtyPcs: r.quantitySold,
    qtyPercent: r.quantitySoldPercent,
    salesRp: r.salesRp,
    salesPercent: r.salesPercent,
    hpp: r.hpp,
    refundPcs: r.refundQty,
    refundRp: r.refundRp,
    grossProfit: r.grossProfitRp,
  };
}

interface SalesLogPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Sales Log — no longer connects to Majoo's webhook API at all (the
 * earlier "Simulated POS Orders" testing harness was removed when
 * this switched to bulk imports). Data now arrives as a monthly
 * "Laporan Penjualan Produk" .xlsx export from Majoo, imported
 * whole — see ImportSalesModal and api/salesImports.ts. Each import
 * covers one non-overlapping period (see createSalesImport's overlap
 * rejection on the backend); this page shows ONE selected period at a
 * time via the period-picker button, rather than a daily/weekly
 * toggle, since the data itself only ever arrives one period at a
 * time.
 *
 * Note this is a real scope boundary worth knowing: Dashboard's Total
 * Revenue/Orders/Sales Trend still read from the old Transaction
 * model (daily/weekly granularity), which this import system does not
 * populate. The two are now independent data sources — imported sales
 * data won't automatically show up on the Dashboard.
 */
export default function SalesLogPage({ onNavigateTab }: SalesLogPageProps) {
  const [imports, setImports] = useState<SalesImportSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SalesImportDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [search, setSearch] = useState("");
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [page, setPage] = useState(1);
  // The unmatched row currently being mapped to a product, if any.
  const [mappingRow, setMappingRow] = useState<SalesImportRow | null>(null);
  /** The row whose detail modal is open, if any. */
  const [detailRow, setDetailRow] = useState<SalesImportRow | null>(null);
  const PAGE_SIZE = 10;
  const periodPickerRef = useRef<HTMLDivElement>(null);

  const loadImports = useCallback(async () => {
    setLoadingList(true);
    try {
      const items = await fetchSalesImports();
      setImports(items);
      // Default to the most recent period the first time the list
      // loads, or if the currently-selected one got deleted.
      setSelectedId((prev) => {
        if (prev && items.some((i) => i.id === prev)) return prev;
        return items[0]?.id ?? null;
      });
    } catch (err) {
      console.error("Failed to load sales imports:", err);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadImports();
  }, [loadImports]);


  useRefreshOnShow(loadImports);

  const loadDetail = useCallback(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    fetchSalesImportById(selectedId)
      .then(setDetail)
      .catch((err) => console.error("Failed to load sales import detail:", err))
      .finally(() => setLoadingDetail(false));
  }, [selectedId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);


  useRefreshOnShow(loadDetail);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (periodPickerRef.current && !periodPickerRef.current.contains(e.target as Node)) {
        setPeriodPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const metrics = useMemo(() => {
    if (!detail) return null;
    const totalSales = detail.rows.reduce((sum, r) => sum + r.salesRp, 0);
    const totalHpp = detail.rows.reduce((sum, r) => sum + r.hpp, 0) + detail.optionsHpp;
    const totalRefundRp = detail.rows.reduce((sum, r) => sum + r.refundRp, 0);
    const totalRefundQty = detail.rows.reduce((sum, r) => sum + r.refundQty, 0);
    const netSales = totalSales - totalRefundRp;
    const cogsRatio = netSales > 0 ? (totalHpp / netSales) * 100 : 0;
    const grossProfit =
      detail.rows.reduce((sum, r) => sum + r.grossProfitRp, 0) - detail.optionsHpp;

    const byQtyPercent = [...detail.rows].sort((a, b) => b.quantitySoldPercent - a.quantitySoldPercent).slice(0, 5);
    const byQty = [...detail.rows].sort((a, b) => b.quantitySold - a.quantitySold).slice(0, 5);
    const byRefund = [...detail.rows]
      .filter((r) => r.refundQty > 0 || r.refundRp > 0)
      .sort((a, b) => b.refundRp - a.refundRp)
      .slice(0, 5);

    return { totalSales, totalHpp, totalRefundRp, totalRefundQty, netSales, cogsRatio, grossProfit, byQtyPercent, byQty, byRefund };
  }, [detail]);

  const filteredRows = useMemo(() => {
    if (!detail) return [];
    const rows = [...detail.rows].sort((a, b) => b.salesRp - a.salesRp);
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => r.productName.toLowerCase().includes(q) || r.importedProductName.toLowerCase().includes(q));
  }, [detail, search]);

  // Reset to page 1 whenever the period or the search narrows/widens
  // the list — otherwise switching periods could land on a page past
  // the end of the new list.
  useEffect(() => {
    setPage(1);
  }, [selectedId, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pagedRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const trendPoints = useMemo(() => {
    return [...imports]
      .sort((a, b) => new Date(a.periodStart).getTime() - new Date(b.periodStart).getTime())
      .map((imp) => ({
        label: formatPeriodLabel(imp.periodStart, imp.periodEnd),
        value: imp.totalPenjualan,
      }));
  }, [imports]);

  function buildSummaryLines() {
    if (!metrics || !detail) return [];
    return [
      { label: "Periode", value: formatExactPeriod(detail.periodStart, detail.periodEnd) },
      { label: "Penjualan", value: metrics.totalSales },
      { label: "Refund", value: metrics.totalRefundRp },
      { label: "Penjualan Bersih", value: metrics.netSales },
      ...(detail.optionsHpp > 0
        ? [
            { label: "HPP produk", value: metrics.totalHpp - detail.optionsHpp },
            { label: "HPP pilihan (beans, es, dll.; tidak ada di tabel)", value: detail.optionsHpp },
          ]
        : []),
      { label: "HPP", value: metrics.totalHpp },
      { label: "Laba Kotor (belum dikurangi gaji, sewa, dll.)", value: metrics.grossProfit },
    ];
  }

  function handleExportExcel() {
    if (!detail) return;
    exportToExcel(
      `sales-log-${detail.periodStart.slice(0, 7)}`,
      "Sales Log",
      EXPORT_COLUMNS,
      detail.rows.map(toExportRow),
      buildSummaryLines()
    );
  }

  function handleExportPdf() {
    if (!detail) return;
    exportToPdf(
      `sales-log-${detail.periodStart.slice(0, 7)}`,
      `Sales Log — ${formatPeriodLabel(detail.periodStart, detail.periodEnd)}`,
      EXPORT_COLUMNS,
      detail.rows.map(toExportRow),
      buildSummaryLines()
    );
  }

  async function handleDeleteImport() {
    if (!detail) return;
    const confirmed = window.confirm(
      `Delete the imported data for ${formatPeriodLabel(detail.periodStart, detail.periodEnd)}? The stock its sales deducted will be given back.${isRunchiseImport(detail.id) ? " Its options in Ekstra Tracking are deleted too, because both came from one Runchise file." : ""} This can't be undone, and that period can be re-imported afterward.`
    );
    if (!confirmed) return;
    try {
      await deleteSalesImport(detail.id);
      setSelectedId(null);
      loadImports();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete this import.");
    }
  }

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <TopBar
          breadcrumb={
            <>
              Main <span className="mx-1">›</span> Sales Log
            </>
          }
          search={
            detail && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
                />
              </div>
            )
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Sales Log</h1>
          <div className="flex flex-wrap items-center gap-3">
            {/* Period filter — a button, not a daily/weekly toggle,
                since data only ever arrives one imported period at a
                time. */}
            <div className="relative" ref={periodPickerRef}>
              <button
                onClick={() => setPeriodPickerOpen((v) => !v)}
                disabled={imports.length === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50 disabled:opacity-50"
              >
                {detail ? formatPeriodLabel(detail.periodStart, detail.periodEnd) : "No period imported"}
                <ChevronDown className="w-4 h-4" />
              </button>
              {periodPickerOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 py-1.5 max-h-80 overflow-y-auto">
                  {imports.map((imp) => (
                    <button
                      key={imp.id}
                      onClick={() => {
                        setSelectedId(imp.id);
                        setPeriodPickerOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-sm text-left hover:bg-gray-50 ${
                        imp.id === selectedId ? "font-semibold text-accent-primary" : "text-parang-text"
                      }`}
                    >
                      {formatPeriodLabel(imp.periodStart, imp.periodEnd)}
                      <span className="text-xs text-parang-subtle font-mono">{imp.rowCount} produk</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} />
            <button
              onClick={() => setImportModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
            >
              <Upload className="w-4 h-4" />
              Import Data
            </button>
          </div>
        </div>

        {loadingList && imports.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading sales imports...</p>
        ) : imports.length === 0 ? (
          <div className="bg-white rounded-lg border border-parang-outline/30 p-10 text-center">
            <p className="text-sm text-parang-subtle mb-4">
              No sales data imported yet. Upload Runchise's "Daftar Penjualan" export to get started.
            </p>
            <button
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
            >
              <Upload className="w-4 h-4" />
              Import Data
            </button>
          </div>
        ) : (loadingDetail && detail?.id !== selectedId) || !detail || !metrics ? (
          <p className="text-sm text-parang-subtle">Loading period data...</p>
        ) : (
          <>
            {(() => {
              const sellable = detail.rows.filter((r) => r.quantitySold > 0);
              const posted = sellable.filter((r) => r.stockPosted).length;
              const ready = sellable.filter((r) => !r.stockPosted && r.productMatched).length;
              return (
                <StockPostingBanner
                  totalRows={sellable.length}
                  postedRows={posted}
                  readyRows={ready}
                  unlinkedRows={sellable.length - posted - ready}
                  linkHint="matched to a product"
                  onPostPending={async () => {
                    const result = await postPendingSales();
                    loadDetail();
                    loadImports();
                    return result;
                  }}
                />
              );
            })()}

            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mb-2">
                  <Wallet className="w-3.5 h-3.5" />
                  Penjualan Bersih
                </p>
                <p className="text-xl font-bold text-parang-text">{formatRupiah(metrics.netSales)}</p>
              </div>

              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mb-2">
                  Units Sold — Top Products
                </p>
                <div className="space-y-1">
                  {metrics.byQty.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-parang-text">{r.productName}</span>
                      <span className="font-mono font-semibold text-parang-text shrink-0 ml-2">
                        {r.quantitySold.toLocaleString("id-ID")} pcs
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mb-2">
                  Product Mix — % of Units Sold
                </p>
                <div className="space-y-1">
                  {metrics.byQtyPercent.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-parang-text">{r.productName}</span>
                      <span className="font-mono font-semibold text-parang-text shrink-0 ml-2">
                        {formatPercent(r.quantitySoldPercent)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mb-2">
                  <PieChart className="w-3.5 h-3.5" />
                  COGS Ratio
                </p>
                <p className="text-xl font-bold text-parang-text">{metrics.cogsRatio.toFixed(1)}%</p>
                <p className="text-[11px] text-parang-subtle mt-1">
                  {metrics.totalHpp === 0 ? "no recipe cost for this period yet" : "of net sales"}
                </p>
              </div>
            </div>

            {/* Chart + Refunds panel */}
            <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4 mb-6">
              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
                  Total Sales by Imported Period
                </p>
                <h2 className="text-[15px] font-semibold text-parang-text mb-4">
                  Across every month imported so far
                </h2>
                {trendPoints.length > 1 ? (
                  <SimpleAreaChart points={trendPoints} formatValue={formatRupiah} />
                ) : (
                  <p className="text-sm text-parang-subtle py-16 text-center">
                    Import at least two periods to see a trend across months.
                  </p>
                )}
              </div>

              <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
                  <Package className="w-3.5 h-3.5" />
                  Refunds
                </p>
                <h2 className="text-[15px] font-semibold text-parang-text mb-1">
                  {metrics.totalRefundQty} pcs · {formatRupiah(metrics.totalRefundRp)}
                </h2>
                <p className="text-xs text-parang-subtle mb-4">By product, this period</p>
                {metrics.byRefund.length === 0 ? (
                  <p className="text-sm text-parang-subtle">No refunds recorded this period.</p>
                ) : (
                  <div className="space-y-2">
                    {metrics.byRefund.map((r) => (
                      <div key={r.id} className="flex items-center justify-between text-sm">
                        <span className="truncate text-parang-text">{r.productName}</span>
                        <span className="font-mono text-parang-subtle shrink-0 ml-2">
                          {r.refundQty} pcs · {formatRupiah(r.refundRp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Product table */}
            <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4">
                <div>
                  <h2 className="font-semibold text-parang-text">Product Sales — {formatPeriodLabel(detail.periodStart, detail.periodEnd)}</h2>
                  <p className="text-xs text-parang-subtle">Imported from {detail.fileName || "an uploaded file"}</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleDeleteImport}
                    className="p-2 rounded-md border border-parang-outline text-status-error hover:bg-status-lowBg"
                    aria-label="Delete this import"
                    title="Delete this imported period"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* `table-fixed` + percentage widths (summing to 100) keep
                  all ten columns inside the panel instead of letting the
                  browser's auto layout size them to their widest cell and
                  push the whole page into a horizontal scroll. */}
              <div>
                <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm min-w-[900px] lg:min-w-0">
                  <thead>
                    <tr className="bg-info-container/40 text-[11px] font-semibold uppercase tracking-wide text-parang-subtle text-left">
                      <th className="px-3.5 py-2 w-[22%]">Produk</th>
                      <th className="px-3.5 py-2 w-[9%]">Kategori</th>
                      <th className="px-2 py-2 text-right w-[7%]">Terjual (pcs)</th>
                      <th className="px-2 py-2 text-right w-[7%]">Terjual (%)</th>
                      <th className="px-3.5 py-2 text-right w-[15%]">Penjualan (Rp)</th>
                      <th className="px-3.5 py-2 text-right w-[10%]">Penjualan (%)</th>
                      <th className="px-3.5 py-2 text-right w-[13%]">HPP</th>
                      <th className="px-2 py-2 text-right w-[7%]">Refund (pcs)</th>
                      <th className="px-3.5 py-2 text-right w-[10%]">Refund (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.map((r, idx) => (
                      <tr
                        key={r.id}
                        onClick={() => setDetailRow(r)}
                        className={`cursor-pointer hover:bg-gray-50 ${
                          idx !== pagedRows.length - 1 ? "border-b border-parang-divider" : ""
                        }`}
                      >
                        {/* Name and Category come from Product Master
                            via the name match — never from the file, and
                            never from a Product Category directly. An
                            unmatched name falls back to Majoo's own name
                            and is badged rather than silently guessed. */}
                        <td className="px-3.5 py-2 font-medium text-parang-text">
                          {/* Full name, no truncation — it wraps onto a
                              second line rather than ellipsing. */}
                          <div className="flex items-start gap-2">
                            <span>{r.productName}</span>
                            {/* Icon-only badge. The label the text used
                                to carry now lives in aria-label so the
                                button still announces itself, and the
                                tooltip is unchanged. */}
                            {!r.productMatched && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMappingRow(r);
                                }}
                                aria-label={`Unmatched product "${r.importedProductName}" — link it to a product`}
                                title={`No product named "${r.importedProductName}" in Product Master. Click to link it to a product.`}
                                className="inline-flex shrink-0 items-center justify-center mt-0.5 p-1 rounded-full bg-status-lowBg text-status-low hover:opacity-80"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td
                          className="px-3.5 py-2 text-parang-subtle truncate"
                          title={r.productMatched ? r.productCategory || undefined : undefined}
                        >
                          {r.productMatched ? r.productCategory || "—" : "—"}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-parang-text truncate">{r.quantitySold.toLocaleString("id-ID")}</td>
                        <td className="px-2 py-2 text-right font-mono text-parang-subtle truncate">{formatPercent(r.quantitySoldPercent)}</td>
                        <td className="px-3.5 py-2 text-right font-mono font-semibold text-parang-text truncate">{formatRupiah(r.salesRp)}</td>
                        <td className="px-3.5 py-2 text-right font-mono text-parang-subtle truncate">{formatPercent(r.salesPercent)}</td>
                        {/* HPP shows the amount in full — no truncation,
                            no wrap. Its column is sized for it below. */}
                        <td
                          className="px-3.5 py-2 text-right font-mono text-parang-subtle whitespace-nowrap"
                          title={r.hppMatched ? "From this product's current recipe cost" : "No product with this name in Product Master — showing 0 rather than the file's own HPP"}
                        >
                          {r.hppMatched ? formatRupiah(r.hpp) : "— "}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-parang-subtle truncate">{r.refundQty}</td>
                        {/* Abbreviated for width; the full amount is in
                            the tooltip, and sorting/export use the raw
                            number. */}
                        <td
                          className="px-3.5 py-2 text-right font-mono text-parang-subtle whitespace-nowrap"
                          title={formatRupiah(r.refundRp)}
                        >
                          {formatCompactRupiah(r.refundRp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {filteredRows.length === 0 && (
                  <p className="text-sm text-parang-subtle px-6 py-6">No products match "{search}".</p>
                )}
              </div>

              {filteredRows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider">
                  <p className="text-sm text-parang-subtle font-mono">
                    Showing {pagedRows.length} of {filteredRows.length} products
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm text-parang-subtle font-mono whitespace-nowrap">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {detailRow && detail && (
        <SalesRowDetailModal
          row={detailRow}
          periodLabel={formatPeriodLabel(detail.periodStart, detail.periodEnd)}
          onClose={() => setDetailRow(null)}
          // Hands straight over to the existing mapping modal rather
          // than growing a second one.
          onMapProduct={(row) => {
            setDetailRow(null);
            setMappingRow(row);
          }}
        />
      )}
      {mappingRow && (
        <MapProductModal
          row={mappingRow}
          onClose={() => setMappingRow(null)}
          // Re-reads the period so the newly-mapped rows resolve.
          onMapped={loadDetail}
        />
      )}
      {importModalOpen && (
        <ImportSalesModal onClose={() => setImportModalOpen(false)} onImported={loadImports} />
      )}
    </>
  );
}
