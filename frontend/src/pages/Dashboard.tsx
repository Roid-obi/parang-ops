import { useEffect, useMemo, useRef, useState } from "react";
import { Wallet, ShoppingBasket, AlertTriangle, ShieldCheck } from "lucide-react";
import TopBar from "../components/TopBar";
import KPICard from "../components/KPICard";
import ChartCard from "../components/ChartCard";
import CapsuleBadge from "../components/CapsuleBadge";
import Pagination from "../components/Pagination";
import NewPurchaseModal from "../components/NewPurchaseModal";
import SankeyDiagram from "../components/charts/SankeyDiagram";
import MonthPicker from "../components/dashboard/MonthPicker";
import { fetchDashboard } from "../api/dashboard";
import { DashboardMonth, DashboardResponse, LowStockRow } from "../types/dashboard";
import { DatabaseTab } from "../types/navigation";
import { useAuth } from "../context/AuthContext";
import { useRefreshOnShow } from "../context/PageActivityContext";

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** Abbreviated Indonesian units, matching Sales Log's own formatter —
 * used inside the Sankey where full amounts wouldn't fit beside a node. */
function formatCompactRupiah(value: number) {
  const abbreviate = (divisor: number, unit: string) =>
    `Rp ${(value / divisor).toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${unit}`;
  if (Math.abs(value) >= 1_000_000) return abbreviate(1_000_000, "jt");
  if (Math.abs(value) >= 1_000) return abbreviate(1_000, "rb");
  return formatRupiah(value);
}

function formatQuantity(value: number) {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Recent Purchases' own short date — day/month/2-digit year with no
 * leading zeros, e.g. 8 January 2026 → "8/1/26". Built by hand rather
 * than via toLocaleDateString: every locale that gets the day-first
 * order right also pads to two digits, and the padding is the part
 * being asked for here. */
function formatShortDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
}

function formatPeriod(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameMonth =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (sameMonth) return start.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  return `${formatDate(startIso)} – ${formatDate(endIso)}`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function todayLabel() {
  return new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

/** Business Health Snapshot metric — big percentage over a rule whose
 * colour encodes how healthy that percentage is. Thresholds are the
 * component's only judgement call; the number itself is always the
 * backend's. */
function HealthMetric({ label, percent }: { label: string; percent: number }) {
  const tone =
    percent >= 60
      ? "#15803D"
      : percent >= 20
      ? "#D97706"
      : percent > 0
      ? "#DC2626"
      : "#C5C6CC";
  return (
    <div className="min-w-0 flex-1 px-6 py-4">
      <p className="text-sm text-parang-subtle">{label}</p>
      <p className="mt-1 text-2xl font-bold text-parang-text">{percent.toFixed(1)}%</p>
      <div
        className="mt-4 h-[3px] rounded-full"
        style={{ backgroundColor: tone, transition: "background-color 0.3s ease" }}
      />
    </div>
  );
}

/** One label/value pair in the Master Data Directory and Inventory
 * Summary cards. */
function StatLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="truncate text-sm text-parang-subtle">{label}</span>
      <span className="shrink-0 font-mono text-sm font-bold text-parang-text">{value}</span>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="truncate text-xs text-parang-subtle">{label}</p>
      <p className="mt-1 truncate text-lg font-bold text-parang-text">{value}</p>
    </div>
  );
}

function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-gray-100 ${className}`} />;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
      </div>
      <Skeleton className="h-40" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Skeleton className="lg:col-span-2 h-[500px]" />
        <div className="space-y-5">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
      <Skeleton className="h-64" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

/** Shared empty-state line, so every table on the page says "nothing
 * here" the same way. */
function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-8 text-center text-sm text-parang-subtle">
        {children}
      </td>
    </tr>
  );
}

/** Rows per page in the Low Stock Watchlist. */
const WATCHLIST_PAGE_SIZE = 10;

const TIER_BADGE: Record<LowStockRow["tier"], { text: string; tone: "danger" | "warning" }> = {
  OUT_OF_STOCK: { text: "Critical", tone: "danger" },
  LOW_STOCK: { text: "Warning", tone: "warning" },
  IN_STOCK: { text: "Warning", tone: "warning" },
};

/* ------------------------------------------------------------------ */

interface DashboardPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * The Dashboard — a summary page only. Every number on it comes from one
 * aggregating endpoint (GET /api/dashboard) that computes each figure
 * inside the module that owns it: Sales Log's own product-name resolver and Gross
 * Profit formula, Stock List's stock tiering, Products' live recipe
 * costing, Category List / Suppliers' own counts. Nothing is calculated
 * a second time here, and nothing is hard-coded — this file only
 * formats and lays out what that endpoint returns.
 *
 * The filter bar (Date Range / Product Category / Supplier / Search) is
 * the page's single source of truth: it lives here, every section reads
 * the same response, so one change updates all of them together. The
 * Sankey's nodes are clickable and simply write into the same filter
 * state.
 */
export default function DashboardPage({ onNavigateTab }: DashboardPageProps) {
  const { staff } = useAuth();
  /* Empty until the first response: the server decides which month to
   * open on (the newest one with sales), so the page doesn't have to
   * guess before it knows what data exists. */
  const [month, setMonth] = useState<DashboardMonth>("");
  const [reloadToken, setReloadToken] = useState(0);
  const adoptedMonth = useRef<DashboardMonth | null>(null);
  useRefreshOnShow(() => setReloadToken((n) => n + 1));
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [watchlistPage, setWatchlistPage] = useState(1);
  /** The watchlist row whose "Purchase" action opened New Purchase. */
  const [purchasingItem, setPurchasingItem] = useState<LowStockRow | null>(null);

  // Aborting the in-flight request on every month change keeps a slow
  // response from landing after (and overwriting) a newer one.
  useEffect(() => {
    // The month we just adopted from the server's own response — its
    // data is already on screen, so don't fetch the same month twice.
    if (adoptedMonth.current !== null && adoptedMonth.current === month) {
      adoptedMonth.current = null;
      return;
    }
    adoptedMonth.current = null;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchDashboard(month, controller.signal)
      .then((result) => {
        setData(result);
        // Adopt whichever month the server resolved to, so the picker
        // shows what is actually on screen from the very first load.
        if (result.filters.month !== month) {
          adoptedMonth.current = result.filters.month;
          setMonth(result.filters.month);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load the dashboard.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [month, reloadToken]);

  // A month with fewer alerts can leave the watchlist shorter than the
  // page the user was on — page 6 of a 2-page list would render blank.
  useEffect(() => {
    setWatchlistPage(1);
  }, [month]);

  /* The watchlist is paged in the browser rather than by the endpoint:
   * the full list is already in the response (Stock Alerts counts it,
   * and it's what "sort by lowest stock first" is ordered against), so
   * paging it server-side would mean a second round trip per page for
   * data already in hand. */
  const watchlist = data?.lowStock ?? [];
  const watchlistPages = Math.max(1, Math.ceil(watchlist.length / WATCHLIST_PAGE_SIZE));
  const pagedWatchlist = useMemo(() => {
    const start = (watchlistPage - 1) * WATCHLIST_PAGE_SIZE;
    return watchlist.slice(start, start + WATCHLIST_PAGE_SIZE);
  }, [watchlist, watchlistPage]);

  return (
    <>

      <main className="page-main min-w-0 flex-1 animate-fade-in-up">
        <TopBar
          breadcrumb={
            <>
              Home <span className="mx-1">›</span> Dashboard
            </>
          }
        />

        {/* Header — the month picker sits level with the greeting, since
            it scopes everything below it. */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">
              {greeting()}, {staff?.nickname ?? "there"}
            </h1>
            <p className="mt-1 text-sm text-parang-subtle">
              Here is what's happening at Kopi Parang for {todayLabel()}
            </p>
          </div>
          <MonthPicker
            value={month}
            onChange={setMonth}
            options={data?.availableMonths ?? []}
          />
        </div>

        {error ? (
          <div className="rounded-lg border border-status-lowBg bg-status-lowBg/40 p-6">
            <p className="text-sm font-semibold text-status-low">{error}</p>
            <button
              type="button"
              onClick={() => setReloadToken((n) => n + 1)}
              className="mt-3 rounded-md bg-accent-primary px-4 py-2 text-sm font-medium text-white hover:bg-accent-primaryDeep"
            >
              Try again
            </button>
          </div>
        ) : !data ? (
          <DashboardSkeleton />
        ) : (
          <div
            className={`space-y-5 transition-opacity ${loading ? "pointer-events-none opacity-60" : ""}`}
          >
            {/* --- Section 1 — Executive KPI --------------------------- */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <KPICard
                icon={<Wallet className="h-4 w-4" />}
                label="Monthly Revenue"
                value={formatRupiah(data.kpi.revenue.value)}
                delta={{ percent: data.kpi.revenue.deltaPercent }}
              />
              <KPICard
                icon={<ShoppingBasket className="h-4 w-4" />}
                label="Product Sold"
                value={`${data.kpi.productSold.value.toLocaleString("id-ID")} Items`}
                delta={{ percent: data.kpi.productSold.deltaPercent }}
              />
              <KPICard
                icon={<AlertTriangle className="h-4 w-4" />}
                label="Stock Alerts"
                labelColorClassName={
                  data.kpi.stockAlerts.value > 0 ? "text-amber-600" : "text-parang-subtle"
                }
                value={`${data.kpi.stockAlerts.value} Items`}
                badge={
                  data.kpi.stockAlerts.outOfStock > 0
                    ? { text: `${data.kpi.stockAlerts.outOfStock} out of stock`, tone: "danger" }
                    : data.kpi.stockAlerts.value > 0
                    ? { text: `${data.kpi.stockAlerts.value} below trigger`, tone: "warning" }
                    : { text: "All good", tone: "success" }
                }
              />
            </div>

            {/* --- Section 2 — Business Health Snapshot ---------------- */}
            <div className="rounded-lg border border-parang-outline/20 bg-white shadow-sm">
              <div className="flex items-center gap-2 px-6 py-4">
                <ShieldCheck className="h-4 w-4 text-accent-success" />
                <h2 className="text-[15px] font-semibold text-accent-success">
                  Business Health snapshot
                </h2>
              </div>
              <div className="grid grid-cols-1 divide-y divide-parang-divider border-t border-parang-divider sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <HealthMetric label="Net Margin %" percent={data.health.netMarginPercent} />
                <HealthMetric
                  label="Avg Product Margin %"
                  percent={data.health.avgProductMarginPercent}
                />
                <HealthMetric
                  label="Prep Yield Ratio %"
                  percent={data.health.prepYieldRatioPercent}
                />
              </div>
            </div>

            {/* --- Sections 3, 4 & 5 ---------------------------------- */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2">
                <ChartCard
                  title="Sankey Diagram"
                  headerRight={
                    <button
                      type="button"
                      onClick={() => onNavigateTab("stock-purchase")}
                      className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                    >
                      View all
                    </button>
                  }
                >
                  {data.sankey.nodes.length === 0 ? (
                    <p className="py-24 text-center text-sm text-parang-subtle">
                      No purchases or sales in this period yet — the flow appears once there's
                      something to trace.
                    </p>
                  ) : (
                    <SankeyDiagram
                      nodes={data.sankey.nodes}
                      links={data.sankey.links}
                      formatValue={formatCompactRupiah}
                    />
                  )}
                </ChartCard>
              </div>

              <div className="min-w-0 space-y-5">
                {/* Section 4 — Master Data Directory */}
                <ChartCard title="Master Data Directory">
                  <div className="grid grid-cols-2 gap-x-6">
                    <StatLine
                      label="Categories"
                      value={String(data.masterData.categories)}
                    />
                    <StatLine label="Stock Items" value={String(data.masterData.stockItems)} />
                    <StatLine label="Repacks" value={String(data.masterData.repacks)} />
                    <StatLine label="Prep Items" value={String(data.masterData.prepItems)} />
                    <StatLine label="Products" value={String(data.masterData.products)} />
                    <StatLine label="Suppliers" value={String(data.masterData.suppliers)} />
                  </div>
                </ChartCard>

                {/* Section 5 — Inventory Summary */}
                <ChartCard title="Inventory Summary">
                  <div className="grid grid-cols-2 divide-x divide-y divide-parang-divider rounded-lg border border-parang-divider">
                    <SummaryTile
                      label="Total Value"
                      value={formatRupiah(data.inventorySummary.totalValue)}
                    />
                    <SummaryTile
                      label="Items Tracked"
                      value={data.inventorySummary.itemsTracked.toLocaleString("id-ID")}
                    />
                    <SummaryTile
                      label="Repacked On Hand"
                      value={`${formatQuantity(data.inventorySummary.repackedOnHand)} pcs`}
                    />
                    <SummaryTile
                      label="Prepped On Hand"
                      value={formatQuantity(data.inventorySummary.preparedOnHand)}
                    />
                  </div>
                  <div className="mt-3">
                    <StatLine
                      label="Raw stock"
                      value={formatRupiah(data.inventorySummary.rawValue)}
                    />
                    <StatLine
                      label="Repacked stock"
                      value={formatRupiah(data.inventorySummary.repackedValue)}
                    />
                    <StatLine
                      label="Prep stock"
                      value={formatRupiah(data.inventorySummary.preparedValue)}
                    />
                  </div>
                  <p className="mt-2 text-xs text-parang-subtle">
                    Value of stock on hand today, whichever month is selected.
                  </p>
                </ChartCard>
              </div>
            </div>

            {/* --- Section 6 — Low Stock Watchlist -------------------- */}
            <div className="rounded-lg border border-parang-outline/20 bg-white shadow-sm">
              <div className="flex items-center justify-between px-6 py-4">
                <h2 className="text-[15px] font-semibold text-parang-text">Low Stock Watchlist</h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab("stock-purchase")}
                  className="rounded-md border border-parang-outline bg-white px-4 py-2 text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  Order Items
                </button>
              </div>
              <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm min-w-[480px] lg:min-w-0">
                <thead>
                  <tr className="border-y border-parang-divider bg-gray-50/60 text-left text-[11px] font-semibold uppercase tracking-wide text-parang-subtle">
                    <th className="w-[26%] px-6 py-3">Item Name</th>
                    <th className="w-[20%] px-6 py-3">Category</th>
                    <th className="w-[14%] px-6 py-3">Current Stock</th>
                    <th className="w-[14%] px-6 py-3">Threshold</th>
                    <th className="w-[14%] px-6 py-3">Status</th>
                    <th className="w-[12%] px-6 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedWatchlist.length === 0 ? (
                    <EmptyRow colSpan={6}>
                      Nothing is below its trigger level right now.
                    </EmptyRow>
                  ) : (
                    pagedWatchlist.map((item) => (
                      <tr key={item.id} className="border-b border-parang-divider last:border-0">
                        <td
                          className="truncate px-6 py-3.5 font-medium text-parang-text"
                          title={item.name}
                        >
                          {item.name}
                        </td>
                        <td
                          className="truncate px-6 py-3.5 text-parang-subtle"
                          title={item.category ?? undefined}
                        >
                          {item.category ?? "—"}
                        </td>
                        <td
                          className={`whitespace-nowrap px-6 py-3.5 font-mono font-semibold ${
                            item.tier === "OUT_OF_STOCK" ? "text-status-low" : "text-amber-600"
                          }`}
                        >
                          {formatQuantity(item.currentStock)} {item.unit}
                        </td>
                        <td className="whitespace-nowrap px-6 py-3.5 font-mono text-parang-subtle">
                          {formatQuantity(item.minimumStock)} {item.unit}
                        </td>
                        <td className="px-6 py-3.5">
                          <CapsuleBadge
                            text={TIER_BADGE[item.tier].text}
                            tone={TIER_BADGE[item.tier].tone}
                          />
                        </td>
                        <td className="px-6 py-3.5">
                          {/* Opens New Purchase already pointing at this
                              item. The modal is supplier-first, so an
                              item with no linked supplier can't be
                              pre-filled — it says so rather than opening
                              a form that couldn't offer the item. */}
                          <button
                            type="button"
                            onClick={() => setPurchasingItem(item)}
                            disabled={!item.supplierId}
                            title={
                              item.supplierId
                                ? `New purchase of ${item.name} from ${item.supplierName}`
                                : `${item.name} isn't linked to a supplier yet — link one under Suppliers to buy it.`
                            }
                            className="text-sm font-semibold text-blue-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:text-parang-subtle disabled:hover:text-parang-subtle"
                          >
                            Purchase
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              </div>

              {watchlist.length > 0 && (
                <div className="border-t border-parang-divider px-6 py-3.5">
                  <Pagination
                    page={watchlistPage}
                    totalPages={watchlistPages}
                    onChange={setWatchlistPage}
                    summary={`Showing ${(watchlistPage - 1) * WATCHLIST_PAGE_SIZE + 1}–${Math.min(
                      watchlistPage * WATCHLIST_PAGE_SIZE,
                      watchlist.length
                    )} of ${watchlist.length} items`}
                  />
                </div>
              )}
            </div>

            {/* --- Sections 7 & 8 ------------------------------------- */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Section 7 — Recent Purchases */}
              <div className="min-w-0 rounded-lg border border-parang-outline/20 bg-white shadow-sm">
                <div className="flex items-center justify-between px-6 py-4">
                  <h2 className="text-[15px] font-semibold text-parang-text">Recent Purchases</h2>
                  <button
                    type="button"
                    onClick={() => onNavigateTab("stock-purchase")}
                    className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                  >
                    View all
                  </button>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm min-w-[480px] lg:min-w-0">
                  <thead>
                    <tr className="border-y border-parang-divider text-left text-xs text-parang-subtle">
                      <th className="w-[26%] px-6 py-3 font-medium">Supplier</th>
                      <th className="w-[34%] px-6 py-3 font-medium">Items</th>
                      <th className="w-[20%] px-6 py-3 text-right font-medium">Total</th>
                      <th className="w-[20%] px-6 py-3 text-right font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentPurchases.length === 0 ? (
                      <EmptyRow colSpan={4}>No purchases recorded in this period.</EmptyRow>
                    ) : (
                      data.recentPurchases.map((purchase) => (
                        <tr
                          key={purchase.id}
                          className="border-b border-parang-divider last:border-0"
                        >
                          <td
                            className="px-6 py-3.5 text-parang-text"
                            title={purchase.supplier}
                          >
                            {purchase.supplier}
                          </td>
                          <td
                            className="truncate px-6 py-3.5 text-parang-subtle"
                            title={purchase.items.join(", ")}
                          >
                            {purchase.items.join(", ") || "—"}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono font-semibold text-parang-text">
                            {formatRupiah(purchase.total)}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-parang-subtle">
                            {formatShortDate(purchase.purchasedAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>

              {/* Section 8 — Recent Sales Import */}
              <div className="min-w-0 rounded-lg border border-parang-outline/20 bg-white shadow-sm">
                <div className="flex items-center justify-between px-6 py-4">
                  <h2 className="text-[15px] font-semibold text-parang-text">
                    Recent Sales Imports
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateTab("sales-log")}
                    className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                  >
                    View all
                  </button>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm min-w-[480px] lg:min-w-0">
                  <thead>
                    <tr className="border-y border-parang-divider text-left text-xs text-parang-subtle">
                      <th className="w-[30%] px-6 py-3 font-medium">Period</th>
                      <th className="w-[16%] px-6 py-3 font-medium">Status</th>
                      <th className="w-[24%] px-6 py-3 text-right font-medium">Revenue</th>
                      <th className="w-[15%] px-6 py-3 text-right font-medium">Matched</th>
                      <th className="w-[15%] px-6 py-3 text-right font-medium">Unmatched</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentSalesImports.length === 0 ? (
                      <EmptyRow colSpan={5}>Nothing has been imported yet.</EmptyRow>
                    ) : (
                      data.recentSalesImports.map((imp) => (
                        <tr key={imp.id} className="border-b border-parang-divider last:border-0">
                          {/* This list spans every month, so the period
                              feeding the figures above is marked rather
                              than left to be guessed at. */}
                          <td
                            className="truncate px-6 py-3.5 text-parang-text"
                            title={`${imp.fileName ?? "Imported file"} — imported ${formatShortDate(
                              imp.importedAt
                            )}`}
                          >
                            {formatPeriod(imp.periodStart, imp.periodEnd)}
                            {imp.inSelectedMonth && (
                              <span className="ml-2 rounded-full bg-info-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                                Viewing
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3.5">
                            <CapsuleBadge
                              text={imp.status === "SYNCED" ? "Synced" : "Partial"}
                              tone={imp.status === "SYNCED" ? "success" : "warning"}
                            />
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono font-semibold text-parang-text">
                            {formatRupiah(imp.revenue)}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono text-parang-subtle">
                            {imp.matchedProducts}
                          </td>
                          <td
                            className={`px-6 py-3.5 text-right font-mono ${
                              imp.unmatchedProducts > 0
                                ? "font-semibold text-amber-600"
                                : "text-parang-subtle"
                            }`}
                          >
                            {imp.unmatchedProducts}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {purchasingItem?.supplierId && (
          <NewPurchaseModal
            prefill={{
              rawIngredientId: purchasingItem.id,
              supplierId: purchasingItem.supplierId,
            }}
            onClose={() => setPurchasingItem(null)}
            // A purchase moves stock, so the watchlist it was launched
            // from has to be re-read — the item may no longer be on it.
            onSaved={() => setReloadToken((n) => n + 1)}
          />
        )}
      </main>
    </>
  );
}
