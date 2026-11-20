import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Search,
  ChevronDown,
  ChevronRight,
  Trash2,
  ListPlus,
  Wallet,
  PieChart,
  AlertTriangle,
  Link2,
  FlaskConical,
} from "lucide-react";
import TopBar from "../components/TopBar";
import ExportMenu from "../components/ExportMenu";
import ImportExtraSalesModal from "../components/extraTracking/ImportExtraSalesModal";
import MapExtraModal from "../components/extraTracking/MapExtraModal";
import StockPostingBanner from "../components/StockPostingBanner";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  deleteExtraSalesImport,
  postPendingExtraSales,
  fetchExtraSalesImportById,
  fetchExtraSalesImports,
} from "../api/extraSales";
import { ExtraSalesImportDetail, ExtraSalesImportSummary, ExtraSalesRow } from "../types/extraSales";
import { DatabaseTab } from "../types/navigation";
import { useRefreshOnShow } from "../context/PageActivityContext";

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function formatPercent(v: number) {
  return `${(v * 100).toFixed(1)}%`;
}

/** "1.260 gram (1,26 kg)" — grams and millilitres past 1.000 also show
 * the bigger unit, since that's how beans and milk are bought. */
function formatQuantity(value: number, unit: string) {
  const base = `${value.toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${unit}`;
  const u = unit.toLowerCase();
  if (value >= 1000 && (u === "gram" || u === "g")) {
    return `${base} (${(value / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} kg)`;
  }
  if (value >= 1000 && u === "ml") {
    return `${base} (${(value / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} L)`;
  }
  return base;
}

function formatPeriodLabel(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (sameMonth) {
    return start.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  }
  return `${start.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} – ${end.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;
}

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Ekstra", key: "ekstra" },
  { header: "Sub Ekstra", key: "subEkstra" },
  { header: "Jumlah", key: "jumlah" },
  { header: "Penjualan (Rp)", key: "salesRp" },
  { header: "HPP", key: "hpp" },
  { header: "Resep (Product)", key: "resep" },
  { header: "Pemakaian Bahan", key: "bahan" },
];

function toExportRow(r: ExtraSalesRow) {
  return {
    ekstra: r.extraName,
    subEkstra: r.subExtraName,
    jumlah: r.quantity,
    salesRp: r.salesRp,
    hpp: r.hpp,
    resep: r.productName ?? "— (unmapped)",
    bahan: r.ingredients.map((i) => `${i.name} ${formatQuantity(i.totalQuantity, i.unit)}`).join(", ") || "—",
  };
}

interface EkstraGroup {
  key: string;
  name: string;
  rows: ExtraSalesRow[];
  totalQty: number;
  totalSales: number;
  totalHpp: number;
}

interface EkstraTrackingPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Ekstra Tracking — what the owner calls "Additional": every option
 * picked at the till per order (Penyajian › Ice/Hot, Beans ›
 * Classic/Seasonal, FLAVOUR › Rum, ...), including free Rp 0 ones.
 *
 * Data arrives as Majoo's "Laporan Penjualan Sub Ekstra (Rangkuman)"
 * export, one period at a time like Sales Log. That report has no
 * per-product split, so usage is tracked per option: each option is
 * mapped to a Product (normally in the "Additional" category) whose
 * recipe is one serving of it, and this page multiplies that recipe by
 * how many times the option was picked.
 *
 * Laid out like Majoo's own Ekstra list — one card per group, its
 * options underneath — with the period's combined ingredient usage
 * alongside.
 */
export default function EkstraTrackingPage(_props: EkstraTrackingPageProps) {
  const [imports, setImports] = useState<ExtraSalesImportSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ExtraSalesImportDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [search, setSearch] = useState("");
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [mappingRow, setMappingRow] = useState<ExtraSalesRow | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const periodPickerRef = useRef<HTMLDivElement>(null);

  const loadImports = useCallback(async () => {
    setLoadingList(true);
    try {
      const items = await fetchExtraSalesImports();
      setImports(items);
      setSelectedId((prev) => {
        if (prev && items.some((i) => i.id === prev)) return prev;
        return items[0]?.id ?? null;
      });
    } catch (err) {
      console.error("Failed to load ekstra imports:", err);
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
    fetchExtraSalesImportById(selectedId)
      .then(setDetail)
      .catch((err) => console.error("Failed to load ekstra import detail:", err))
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
    const totalQty = detail.rows.reduce((sum, r) => sum + r.quantity, 0);
    const totalSales = detail.rows.reduce((sum, r) => sum + r.salesRp, 0);
    const totalHpp = detail.rows.reduce((sum, r) => sum + r.hpp, 0);
    const unmapped = detail.rows.filter((r) => !r.mapped);
    return { totalQty, totalSales, totalHpp, unmapped };
  }, [detail]);

  /** Rows grouped by Ekstra (case-insensitive — Majoo isn't consistent),
   * busiest group first, busiest option first within it. */
  const groups = useMemo<EkstraGroup[]>(() => {
    if (!detail) return [];
    const q = search.trim().toLowerCase();
    const byKey = new Map<string, EkstraGroup>();
    for (const r of detail.rows) {
      if (
        q &&
        !r.extraName.toLowerCase().includes(q) &&
        !r.subExtraName.toLowerCase().includes(q) &&
        !(r.productName ?? "").toLowerCase().includes(q)
      ) {
        continue;
      }
      const key = r.extraName.toLowerCase();
      const group = byKey.get(key) ?? { key, name: r.extraName, rows: [], totalQty: 0, totalSales: 0, totalHpp: 0 };
      group.rows.push(r);
      group.totalQty += r.quantity;
      group.totalSales += r.salesRp;
      group.totalHpp += r.hpp;
      byKey.set(key, group);
    }
    const result = [...byKey.values()];
    result.forEach((g) => g.rows.sort((a, b) => b.quantity - a.quantity));
    return result.sort((a, b) => b.totalQty - a.totalQty);
  }, [detail, search]);

  function buildSummaryLines() {
    if (!metrics) return [];
    return [
      { label: "Total Options Picked", value: metrics.totalQty.toLocaleString("id-ID") },
      { label: "Ekstra Sales", value: formatRupiah(metrics.totalSales) },
      { label: "Ekstra HPP", value: formatRupiah(metrics.totalHpp) },
    ];
  }

  function handleExportExcel() {
    if (!detail) return;
    exportToExcel(
      `ekstra-tracking-${detail.periodStart.slice(0, 7)}`,
      "Ekstra Tracking",
      EXPORT_COLUMNS,
      detail.rows.map(toExportRow),
      buildSummaryLines()
    );
  }

  function handleExportPdf() {
    if (!detail) return;
    exportToPdf(
      `ekstra-tracking-${detail.periodStart.slice(0, 7)}`,
      `Ekstra Tracking — ${formatPeriodLabel(detail.periodStart, detail.periodEnd)}`,
      EXPORT_COLUMNS,
      detail.rows.map(toExportRow),
      buildSummaryLines()
    );
  }

  async function handleDeleteImport() {
    if (!detail) return;
    const confirmed = window.confirm(
      `Delete the imported Ekstra data for ${formatPeriodLabel(detail.periodStart, detail.periodEnd)}? The stock its options deducted will be given back. This can't be undone, and that period can be re-imported afterward. Option mappings are kept.`
    );
    if (!confirmed) return;
    try {
      await deleteExtraSalesImport(detail.id);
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
              Main <span className="mx-1">›</span> Ekstra Tracking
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
                  placeholder="Search ekstra, option, recipe..."
                  className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
                />
              </div>
            )
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Ekstra Tracking</h1>
            <p className="text-sm text-parang-subtle mt-1">
              Additional options picked at the till — serving (Ice/Hot), beans, flavour — and the
              ingredients they used.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
                      <span className="text-xs text-parang-subtle font-mono">{imp.rowCount} options</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ExportMenu onExportExcel={handleExportExcel} onExportPdf={handleExportPdf} disabled={!detail} />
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
          <p className="text-sm text-parang-subtle">Loading ekstra imports...</p>
        ) : imports.length === 0 ? (
          <div className="bg-white rounded-lg border border-parang-outline/30 p-10 text-center">
            <p className="text-sm text-parang-subtle mb-4">
              No Ekstra data imported yet. Upload Majoo's "Laporan Penjualan Sub Ekstra (Rangkuman)"
              export to get started.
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
              const sellable = detail.rows.filter((r) => r.quantity > 0);
              const posted = sellable.filter((r) => r.stockPosted).length;
              const ready = sellable.filter((r) => !r.stockPosted && r.mapped).length;
              return (
                <StockPostingBanner
                  totalRows={sellable.length}
                  postedRows={posted}
                  readyRows={ready}
                  unlinkedRows={sellable.length - posted - ready}
                  linkHint="mapped to a product"
                  onPostPending={async () => {
                    const result = await postPendingExtraSales();
                    loadDetail();
                    loadImports();
                    return result;
                  }}
                />
              );
            })()}

            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <KpiCard icon={<ListPlus className="w-3.5 h-3.5" />} label="Options Picked">
                <p className="text-xl font-bold text-parang-text">{metrics.totalQty.toLocaleString("id-ID")}×</p>
                <p className="text-[11px] text-parang-subtle mt-1">across {groups.length} Ekstra groups</p>
              </KpiCard>
              <KpiCard icon={<Wallet className="w-3.5 h-3.5" />} label="Ekstra Sales">
                <p className="text-xl font-bold text-parang-text">{formatRupiah(metrics.totalSales)}</p>
                <p className="text-[11px] text-parang-subtle mt-1">paid options only — free ones are Rp 0</p>
              </KpiCard>
              <KpiCard icon={<PieChart className="w-3.5 h-3.5" />} label="Ekstra HPP">
                <p className="text-xl font-bold text-parang-text">{formatRupiah(metrics.totalHpp)}</p>
                <p className="text-[11px] text-parang-subtle mt-1">from each option's recipe product</p>
              </KpiCard>
              <KpiCard icon={<AlertTriangle className="w-3.5 h-3.5" />} label="Unmapped Options">
                <p
                  className={`text-xl font-bold ${
                    metrics.unmapped.length > 0 ? "text-status-low" : "text-status-instock"
                  }`}
                >
                  {metrics.unmapped.length}
                </p>
                <p className="text-[11px] text-parang-subtle mt-1">
                  {metrics.unmapped.length > 0 ? "no recipe yet — usage not counted" : "every option has a recipe"}
                </p>
              </KpiCard>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4 items-start">
              {/* Ekstra groups — one card per group, like Majoo's list */}
              <div className="space-y-4">
                {groups.length === 0 && (
                  <p className="text-sm text-parang-subtle bg-white rounded-lg border border-parang-outline/30 px-6 py-6">
                    No options match "{search}".
                  </p>
                )}
                {groups.map((group) => (
                  <div
                    key={group.key}
                    className="bg-white rounded-lg border border-parang-outline/30 shadow-sm overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-5 py-3.5 border-b border-parang-divider">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-parang-subtle">Ekstra</p>
                        <h2 className="font-semibold text-parang-text">{group.name}</h2>
                      </div>
                      <div className="flex items-center gap-5 text-right">
                        <Stat label="Picked" value={`${group.totalQty.toLocaleString("id-ID")}×`} />
                        <Stat label="Sales" value={formatRupiah(group.totalSales)} />
                        <Stat label="HPP" value={formatRupiah(group.totalHpp)} />
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                    <table className="w-full table-fixed text-sm min-w-[720px] lg:min-w-0">
                      <thead>
                        <tr className="bg-info-container/40 text-[11px] font-semibold uppercase tracking-wide text-parang-subtle text-left">
                          <th className="px-5 py-2 w-[24%]">Sub Ekstra</th>
                          <th className="px-3 py-2 w-[26%]">Share in group</th>
                          <th className="px-3 py-2 text-right w-[10%]">Jumlah</th>
                          <th className="px-3 py-2 text-right w-[14%]">Penjualan</th>
                          <th className="px-3 py-2 text-right w-[12%]">HPP</th>
                          <th className="px-5 py-2 w-[14%]">Resep</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((r) => {
                          const share = group.totalQty > 0 ? r.quantity / group.totalQty : 0;
                          const expanded = expandedRowId === r.id;
                          return (
                            <Fragment key={r.id}>
                              <tr
                                onClick={() => setExpandedRowId(expanded ? null : r.id)}
                                className="cursor-pointer border-t border-parang-divider hover:bg-gray-50"
                              >
                                <td className="px-5 py-2.5 font-medium text-parang-text">
                                  <div className="flex items-center gap-1.5">
                                    <ChevronRight
                                      className={`w-3.5 h-3.5 shrink-0 text-parang-subtle transition-transform ${
                                        expanded ? "rotate-90" : ""
                                      }`}
                                    />
                                    <span className="truncate">{r.subExtraName}</span>
                                    {r.salesRp === 0 && (
                                      <span className="shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-parang-subtle">
                                        FREE
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <div className="h-1.5 flex-1 rounded-full bg-gray-100 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-accent-primary"
                                        style={{ width: `${Math.max(2, share * 100)}%` }}
                                      />
                                    </div>
                                    <span className="w-12 text-right font-mono text-xs text-parang-subtle">
                                      {formatPercent(share)}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-parang-text">
                                  {r.quantity.toLocaleString("id-ID")}
                                  {r.refundQty > 0 && (
                                    <span
                                      className="block text-[10px] text-status-low"
                                      title={`${r.refundQty} refunded (${formatRupiah(r.refundRp)})`}
                                    >
                                      −{r.refundQty} refund
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-parang-text whitespace-nowrap">
                                  {formatRupiah(r.salesRp)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-parang-subtle whitespace-nowrap">
                                  {r.mapped ? formatRupiah(r.hpp) : "—"}
                                </td>
                                <td className="px-5 py-2.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMappingRow(r);
                                    }}
                                    title={r.mapped ? `Recipe: ${r.productName} — click to change` : "No recipe yet — click to map"}
                                    className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium hover:opacity-80 ${
                                      r.mapped
                                        ? "bg-status-instockBg text-status-instock"
                                        : "bg-status-lowBg text-status-low"
                                    }`}
                                  >
                                    {r.mapped ? (
                                      <Link2 className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <AlertTriangle className="w-3 h-3 shrink-0" />
                                    )}
                                    <span className="truncate">{r.mapped ? r.productName : "Map"}</span>
                                  </button>
                                </td>
                              </tr>
                              {expanded && (
                                <tr className="bg-gray-50/70">
                                  <td colSpan={6} className="px-5 py-3">
                                    {r.ingredients.length === 0 ? (
                                      <p className="text-xs text-parang-subtle pl-5">
                                        {r.mapped
                                          ? `"${r.productName}" has no recipe ingredients.`
                                          : "Map this option to a recipe product to see what it used."}
                                      </p>
                                    ) : (
                                      <div className="pl-5 space-y-1">
                                        {r.ingredients.map((ing) => (
                                          <div key={ing.key} className="flex items-center justify-between text-xs">
                                            <span className="text-parang-text">
                                              {ing.name}
                                              <span className="text-parang-subtle">
                                                {" "}
                                                · {formatQuantity(ing.quantityPerServing, ing.unit)} × {r.quantity}
                                              </span>
                                            </span>
                                            <span className="font-mono text-parang-text">
                                              {formatQuantity(ing.totalQuantity, ing.unit)}
                                              <span className="text-parang-subtle"> · {formatRupiah(ing.totalCost)}</span>
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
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
                ))}
              </div>

              {/* Combined ingredient usage across every mapped option */}
              <div className="space-y-4 lg:sticky lg:top-6">
                <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
                    <FlaskConical className="w-3.5 h-3.5" />
                    Ingredient Usage
                  </p>
                  <h2 className="text-[15px] font-semibold text-parang-text mb-1">
                    {formatPeriodLabel(detail.periodStart, detail.periodEnd)}
                  </h2>
                  <p className="text-xs text-parang-subtle mb-4">
                    Every mapped option's recipe × times picked, combined.
                  </p>
                  {detail.ingredientUsage.length === 0 ? (
                    <p className="text-sm text-parang-subtle">
                      Nothing yet — map options to recipe products to start tracking.
                    </p>
                  ) : (
                    <div className="divide-y divide-parang-divider">
                      {detail.ingredientUsage.map((u) => (
                        <div key={u.key} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-sm font-medium text-parang-text">{u.name}</span>
                            <span className="font-mono text-sm text-parang-text whitespace-nowrap">
                              {formatQuantity(u.totalQuantity, u.unit)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-3 mt-0.5">
                            <span className="text-[11px] text-parang-subtle truncate" title={u.usedBy.join(", ")}>
                              {u.usedBy.join(", ")}
                            </span>
                            <span className="font-mono text-[11px] text-parang-subtle whitespace-nowrap">
                              {formatRupiah(u.totalCost)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
                  <div className="flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">Source File</p>
                      <p className="text-sm text-parang-text truncate" title={detail.fileName ?? undefined}>
                        {detail.fileName || "an uploaded file"}
                      </p>
                      {detail.importedBy && (
                        <p className="text-[11px] text-parang-subtle">Imported by {detail.importedBy}</p>
                      )}
                    </div>
                    <button
                      onClick={handleDeleteImport}
                      className="p-2 rounded-md border border-parang-outline text-status-error hover:bg-status-lowBg shrink-0"
                      aria-label="Delete this import"
                      title="Delete this imported period"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {mappingRow && (
        <MapExtraModal row={mappingRow} onClose={() => setMappingRow(null)} onMapped={loadDetail} />
      )}
      {importModalOpen && (
        <ImportExtraSalesModal onClose={() => setImportModalOpen(false)} onImported={loadImports} />
      )}
    </>
  );
}

function KpiCard({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mb-2">
        {icon}
        {label}
      </p>
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-parang-subtle">{label}</p>
      <p className="font-mono text-sm font-semibold text-parang-text">{value}</p>
    </div>
  );
}
