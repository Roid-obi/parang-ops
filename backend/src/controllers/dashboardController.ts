import { Request, Response } from "express";
import prisma from "../prismaClient";
import { percentDelta } from "../utils/analyticsPeriod";
import { comparableLowStockThreshold, deriveStockTier } from "../utils/stockStatus";
import { getInventoryValue } from "../services/inventoryValue";
import { getPurchaseTotals } from "../services/purchaseTotals";
import { runchiseOptionCosts } from "../utils/runchiseImport";
import { buildProductIndex, resolveProductsForRows, ProductIndex } from "./salesImportController";
import { productNameKey } from "../utils/productName";

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

interface DashboardFilters {
  /** The selected calendar month, as "YYYY-MM". */
  month: string;
  from: Date;
  to: Date;
  /** The month immediately before, for the KPI deltas. */
  previousFrom: Date;
  previousTo: Date;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The Dashboard is a one-month view: a single "YYYY-MM" is the only
 * thing that scopes it, and every section reads the same window. The
 * comparison window is simply the month before, so the KPI deltas always
 * mean "vs. last month".
 *
 * An unparseable or missing month falls back to the current one rather
 * than erroring — a bad query string shouldn't blank the page.
 */
function parseFilters(req: Request, fallback: Date): DashboardFilters {
  const raw = String(req.query.month ?? "");
  const match = /^(\d{4})-(\d{2})$/.exec(raw);

  const year = match ? Number(match[1]) : fallback.getFullYear();
  const monthIndex = match ? Number(match[2]) - 1 : fallback.getMonth();
  const valid = monthIndex >= 0 && monthIndex <= 11;

  const from = valid
    ? new Date(year, monthIndex, 1)
    : new Date(fallback.getFullYear(), fallback.getMonth(), 1);
  // Day 0 of the next month is the last day of this one — no month-length
  // table, and February/leap years take care of themselves.
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 0, 23, 59, 59, 999);
  const previousFrom = new Date(from.getFullYear(), from.getMonth() - 1, 1);
  const previousTo = new Date(from.getTime() - 1);

  return { month: monthKey(from), from, to, previousFrom, previousTo };
}

/* ------------------------------------------------------------------ */
/* Sales — the Sales Log module (SalesImport / SalesImportRow)         */
/* ------------------------------------------------------------------ */

/**
 * Sales data arrives one imported PERIOD at a time (a Majoo monthly
 * report), so an import is the smallest slice that exists — there are no
 * per-day sales rows to filter on. A date range therefore selects every
 * import whose own period OVERLAPS the selected month, which is the
 * honest reading of "sales in this month" given the grain of the data:
 * a report covering 1–30 June counts towards June.
 */
function overlappingImportsWhere(from: Date, to: Date) {
  return { periodStart: { lte: to }, periodEnd: { gte: from } };
}

type ResolvedRow = Awaited<ReturnType<typeof resolveProductsForRows>>[number] & {
  importId: string;
  salesRp: number;
  refundRp: number;
  hppRefund: number;
  quantitySold: number;
};

/** Omzet: money given back isn't revenue. */
function netSalesOf(row: ResolvedRow): number {
  return row.salesRp - row.refundRp;
}

/** Gross Profit, defined exactly as Sales Log's own detail endpoint
 * defines it (getSalesImportById) — never a second formula. */
function grossProfitOf(row: ResolvedRow): number {
  return netSalesOf(row) - row.hpp + row.hppRefund;
}

/**
 * Every sales row in the window, with each row already resolved against
 * Product Master by product name using Sales Log's own resolver — so HPP, product
 * name, and category here are identical to what the Sales Log page
 * shows, rather than a parallel re-derivation.
 *
 * The one addition: what a Runchise import's options cost is spread over
 * its rows by sales. The report doesn't say which product each option went
 * with, but the totals must include it.
 */
async function loadSalesRows(
  from: Date,
  to: Date,
  productIndex: ProductIndex
): Promise<ResolvedRow[]> {
  const imports = await prisma.salesImport.findMany({
    where: overlappingImportsWhere(from, to),
    select: { id: true, rows: { include: { transaction: { select: { cogsAmount: true } } } } },
  });
  const rows = imports.flatMap((i) => i.rows);
  const resolved = (await resolveProductsForRows(rows, productIndex)) as ResolvedRow[];

  const optionCosts = await runchiseOptionCosts(imports.map((i) => i.id));
  for (const [importId, cost] of optionCosts) {
    const importRows = resolved.filter((row) => row.importId === importId);
    const sales = importRows.reduce((sum, row) => sum + row.salesRp, 0);
    if (sales <= 0) continue;
    let soldSoFar = 0;
    let given = 0;
    for (const row of importRows) {
      soldSoFar += row.salesRp;
      const upToHere = Math.round((cost * soldSoFar) / sales);
      row.hpp += upToHere - given;
      given = upToHere;
    }
  }
  return resolved;
}

interface SalesTotals {
  revenue: number;
  quantitySold: number;
  hpp: number;
  grossProfit: number;
}

function totalSales(rows: ResolvedRow[]): SalesTotals {
  return rows.reduce<SalesTotals>(
    (acc, row) => ({
      revenue: acc.revenue + netSalesOf(row),
      quantitySold: acc.quantitySold + row.quantitySold,
      hpp: acc.hpp + row.hpp,
      grossProfit: acc.grossProfit + grossProfitOf(row),
    }),
    { revenue: 0, quantitySold: 0, hpp: 0, grossProfit: 0 }
  );
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/* ------------------------------------------------------------------ */

/**
 * GET /api/dashboard?month=YYYY-MM
 *
 * One aggregating endpoint for the whole page, scoped to one calendar
 * month — every figure is computed from the modules that own it (Sales
 * Log's own product-name resolver and Gross Profit formula, Stock List's stock
 * tiering, Products' live recipe costing, Category List / Suppliers'
 * own counts), never re-derived here, so the Dashboard can't drift out
 * of sync with the pages it summarises.
 */
export async function getDashboard(req: Request, res: Response) {
  try {
    // Which months the picker can offer, newest first — every month a
    // sales report covers, plus every month with a purchase. Without
    // this the picker would be an open-ended date input over mostly
    // empty months.
    const [importPeriods, purchaseDates] = await Promise.all([
      prisma.salesImport.findMany({
        select: { periodStart: true },
        orderBy: { periodStart: "desc" },
      }),
      prisma.purchase.findMany({ select: { purchasedAt: true } }),
    ]);
    const availableMonths = [
      ...new Set([
        ...importPeriods.map((i) => monthKey(i.periodStart)),
        ...purchaseDates.map((p) => monthKey(p.purchasedAt)),
      ]),
    ].sort((a, b) => b.localeCompare(a));

    // With no month asked for, land on the newest month that actually
    // has sales rather than the current calendar month — otherwise a
    // freshly imported period sits there unnoticed behind an empty
    // dashboard, which is exactly the "import doesn't show up" problem.
    const defaultMonth = importPeriods[0]?.periodStart ?? new Date();
    const filters = parseFilters(req, defaultMonth);
    const { from, to, previousFrom, previousTo } = filters;

    // Product Master is re-costed live on every resolve, so it is read
    // ONCE here and shared by every row set below (current window,
    // comparison window, and each recent import).
    const productIndex = await buildProductIndex();

    const [
      salesRows,
      previousSalesRows,
      ingredients,
      purchaseTotals,
      latestPurchases,
      inventoryValue,
      prepLogs,
      recentImports,
      counts,
      packedTotal,
      preparedTotal,
    ] = await Promise.all([
      loadSalesRows(from, to, productIndex),
      loadSalesRows(previousFrom, previousTo, productIndex),
      // One read of Stock List serves Stock Alerts and the Low Stock
      // Watchlist — the spec's "avoid duplicated queries".
      prisma.rawIngredient.findMany({
        select: {
          id: true,
          namaBahan: true,
          stok: true,
          satuan: true,
          lowStockThreshold: true,
          lowStockThresholdUnit: true,
          planningUnit: true,
          weightPerPack: true,
          weightPerPackUnit: true,
          inventoryCategory: { select: { id: true, name: true, inventoryType: true } },
          supplierLinks: { select: { supplier: { select: { id: true, supplierName: true } } } },
        },
      }),
      getPurchaseTotals(from, to),
      prisma.purchase.findMany({
        where: { purchasedAt: { gte: from, lte: to } },
        include: {
          items: {
            select: {
              quantity: true,
              rawIngredient: { select: { namaBahan: true, satuan: true } },
            },
          },
        },
        orderBy: { purchasedAt: "desc" },
        take: 5,
      }),
      getInventoryValue(),
      prisma.preparationLog.findMany({
        where: { createdAt: { gte: from, lte: to } },
        select: {
          totalOutputQuantity: true,
          outputUnit: true,
          ingredients: {
            select: {
              quantity: true,
              packedStock: { select: { weightPerPack: true, weightUnit: true } },
            },
          },
        },
      }),
      // Deliberately NOT scoped to the selected month. This section
      // answers "did my latest import land, and is it mapped?" — scoping
      // it meant a fresh import stayed invisible until you happened to
      // switch to the month it covered, which is exactly the moment you
      // most need to see it. Ordered by when it was IMPORTED (createdAt),
      // not by the period it covers, so re-importing an old period still
      // surfaces it at the top.
      prisma.salesImport.findMany({
        include: { rows: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      Promise.all([
        prisma.inventoryCategory.count(),
        prisma.rawIngredient.count(),
        prisma.repackedItem.count(),
        prisma.prepItem.count(),
        prisma.menu.count(),
        prisma.supplier.count(),
      ]),
      prisma.packedStock.aggregate({ _sum: { stok: true } }),
      prisma.preparedIngredient.aggregate({ _sum: { stok: true } }),
    ]);

    /* --- Section 1 — Executive KPI -------------------------------- */

    const current = totalSales(salesRows);
    const previous = totalSales(previousSalesRows);

    // Stock tiering is Stock List's own rule (deriveStockTier over a
    // unit-comparable threshold) — "current_stock <= minimum_stock" as
    // the spec puts it, with the Purchase-Unit conversion the threshold
    // may need before it can be compared to stock at all.
    const tiered = ingredients.map((item) => ({
      ...item,
      comparableThreshold:
        comparableLowStockThreshold(item.lowStockThreshold, item) ?? item.lowStockThreshold,
      tier: deriveStockTier(
        item.stok,
        comparableLowStockThreshold(item.lowStockThreshold, item) ?? item.lowStockThreshold
      ),
    }));
    const alerting = tiered.filter((item) => item.tier !== "IN_STOCK");

    /* --- Section 2 — Business Health Snapshot ---------------------- */

    const netMarginPercent =
      current.revenue > 0 ? round1((current.grossProfit / current.revenue) * 100) : 0;

    // "Average Gross Margin of all sold products": per PRODUCT, not per
    // row — a product sold across several imported periods counts once,
    // at its combined margin — and unmatched products are excluded, since an
    // unmatched row has no product and resolves to HPP 0, which would
    // otherwise inflate the average to a fake 100%.
    const perProduct = new Map<string, { revenue: number; grossProfit: number }>();
    for (const row of salesRows) {
      if (!row.productId) continue;
      const entry = perProduct.get(row.productId) ?? { revenue: 0, grossProfit: 0 };
      entry.revenue += netSalesOf(row);
      entry.grossProfit += grossProfitOf(row);
      perProduct.set(row.productId, entry);
    }
    const productMargins = [...perProduct.values()]
      .filter((p) => p.revenue > 0)
      .map((p) => (p.grossProfit / p.revenue) * 100);
    const avgProductMarginPercent =
      productMargins.length > 0
        ? round1(productMargins.reduce((a, b) => a + b, 0) / productMargins.length)
        : 0;

    // Prep Yield Ratio: total output ÷ total input across the window's
    // batches. Input is a PACK COUNT (see PreparationLogIngredient), so
    // it's converted to the pack's own weight/volume first; a batch whose
    // input unit doesn't match its output unit is skipped rather than
    // compared across incompatible units (this app has no general
    // unit-conversion table).
    let prepOutput = 0;
    let prepInput = 0;
    for (const log of prepLogs) {
      const input = log.ingredients.reduce((sum, line) => {
        const pack = line.packedStock;
        if (!pack?.weightPerPack) return sum;
        if (pack.weightUnit?.trim().toLowerCase() !== log.outputUnit?.trim().toLowerCase()) {
          return sum;
        }
        return sum + line.quantity * pack.weightPerPack;
      }, 0);
      if (input <= 0) continue;
      prepInput += input;
      prepOutput += log.totalOutputQuantity;
    }
    const prepYieldRatioPercent = prepInput > 0 ? round1((prepOutput / prepInput) * 100) : 0;

    /* --- Section 3 — Inventory Flow (Sankey) ----------------------- */

    // Suppliers → Stock Purchase: the real spend per supplier name.
    const purchaseTotal = purchaseTotals.total;

    // Product Category → HPP / Gross Profit: real, straight off the
    // resolved sales rows. Rows whose product has no category (or no
    // product at all) are grouped under one explicit "Uncategorised"
    // bucket rather than silently dropped, so the totals still add up.
    const UNCATEGORISED = "uncategorised";
    const byCategory = new Map<string, { name: string; hpp: number; grossProfit: number }>();
    for (const row of salesRows) {
      const key = row.productCategoryId ?? UNCATEGORISED;
      const entry = byCategory.get(key) ?? {
        name: row.productCategory ?? "Uncategorised",
        hpp: 0,
        grossProfit: 0,
      };
      entry.hpp += row.hpp;
      entry.grossProfit += grossProfitOf(row);
      byCategory.set(key, entry);
    }
    const totalCategoryHpp = [...byCategory.values()].reduce((sum, c) => sum + c.hpp, 0);

    interface SankeyNode {
      id: string;
      name: string;
      column: 0 | 1 | 2 | 3;
    }
    const nodes: SankeyNode[] = [];
    const links: { source: string; target: string; value: number }[] = [];

    for (const { supplier: name, total: value } of purchaseTotals.bySupplier) {
      if (value <= 0) continue;
      const id = `supplier:${name}`;
      nodes.push({ id, name, column: 0 });
      links.push({ source: id, target: "purchases", value });
    }

    if (nodes.length > 0 || purchaseTotal > 0) {
      nodes.push({ id: "purchases", name: "Stock Purchase", column: 1 });
    }

    for (const [key, category] of byCategory) {
      const id = `category:${key}`;
      nodes.push({ id, name: category.name, column: 2 });
      // "Allocated purchase value used by products inside each
      // category": real purchase spend split by each category's share of
      // total COGS — the only signal in the data that ties purchased
      // stock to the categories that consumed it. Falls back to an even
      // split when nothing has any HPP yet, so the flow is still drawn.
      if (purchaseTotal > 0) {
        const share =
          totalCategoryHpp > 0 ? category.hpp / totalCategoryHpp : 1 / byCategory.size;
        const allocated = Math.round(purchaseTotal * share);
        // A category that consumed nothing gets no ribbon at all rather
        // than a zero-width one.
        if (allocated > 0) links.push({ source: "purchases", target: id, value: allocated });
      }
      if (category.hpp > 0) links.push({ source: id, target: "hpp", value: category.hpp });
      if (category.grossProfit > 0) {
        links.push({ source: id, target: "grossProfit", value: category.grossProfit });
      }
    }

    if (byCategory.size > 0) {
      nodes.push({ id: "hpp", name: "HPP", column: 3 });
      nodes.push({ id: "grossProfit", name: "Gross Profit", column: 3 });
    }

    /* --- Sections 4 & 5 — Directory and Inventory Summary ---------- */

    const [categoryCount, stockItemCount, repackCount, prepItemCount, productCount, supplierCount] =
      counts;

    /* --- Section 6 — Low Stock Watchlist --------------------------- */

    // Stock levels are current-state, not history, so the watchlist is
    // deliberately NOT scoped to the selected month — an item that is
    // below its trigger right now needs ordering whichever month is on
    // screen.
    const lowStock = alerting
      // "Sort by lowest stock first" — measured as how far below its own
      // trigger each item sits, so a 2kg item on a 10kg trigger outranks
      // a 4-bottle item on a 6-bottle trigger. Raw quantities across
      // different units aren't comparable; a ratio is.
      .sort((a, b) => {
        const ratio = (i: typeof a) =>
          i.comparableThreshold > 0 ? i.stok / i.comparableThreshold : i.stok;
        return ratio(a) - ratio(b) || a.stok - b.stok;
      })
      .map((item) => {
        // New Purchase is supplier-first (its Item dropdown is built
        // from what the chosen supplier supplies), so the watchlist's
        // "Purchase" action can only pre-fill an item that HAS a linked
        // supplier — which is why the link travels with the row.
        const link = item.supplierLinks[0]?.supplier ?? null;
        return {
          id: item.id,
          name: item.namaBahan,
          category: item.inventoryCategory?.name ?? null,
          inventoryType: item.inventoryCategory?.inventoryType ?? null,
          currentStock: item.stok,
          minimumStock: item.comparableThreshold,
          unit: item.satuan,
          tier: item.tier,
          supplierId: link?.id ?? null,
          supplierName: link?.supplierName ?? null,
        };
      });

    /* --- Section 7 — Recent Purchases ------------------------------ */

    const recentPurchases = latestPurchases.map((purchase) => ({
      id: purchase.id,
      supplier: purchase.supplier,
      items: purchase.items.map(
        (line) => `${line.quantity}${line.rawIngredient.satuan} ${line.rawIngredient.namaBahan}`
      ),
      total: purchase.totalPrice,
      purchasedAt: purchase.purchasedAt,
    }));

    /* --- Section 8 — Recent Sales Import --------------------------- */

    // Matched/unmatched are counted over DISTINCT product names, not
    // rows: the same unmatched name repeated across many rows is one
    // thing to go and fix, not many.
    const recentSalesImports = await Promise.all(
      recentImports.map(async (imp) => {
        const resolved = (await resolveProductsForRows(imp.rows, productIndex)) as ResolvedRow[];
        const matched = new Set<string>();
        const unmatched = new Set<string>();
        for (const row of resolved) {
          (row.productMatched ? matched : unmatched).add(productNameKey(row.importedProductName));
        }
        return {
          id: imp.id,
          periodStart: imp.periodStart,
          periodEnd: imp.periodEnd,
          importedAt: imp.createdAt,
          fileName: imp.fileName,
          /** Whether this import overlaps the month currently on screen —
           * lets the UI mark the ones the KPIs above are actually built
           * from, since the list itself spans every month. */
          inSelectedMonth: imp.periodStart <= to && imp.periodEnd >= from,
          revenue: resolved.reduce((sum, row) => sum + netSalesOf(row), 0),
          matchedProducts: matched.size,
          unmatchedProducts: unmatched.size,
          // There is no stored status column — an import is "Synced" once
          // every product name in it resolves to a product, and "Partial" while any
          // still needs mapping. Derived, so it corrects itself the moment
          // a name is linked.
          status: (unmatched.size === 0 ? "SYNCED" : "PARTIAL") as "SYNCED" | "PARTIAL",
        };
      })
    );

    res.json({
      filters: { month: filters.month, from, to },
      availableMonths,
      kpi: {
        revenue: {
          value: current.revenue,
          deltaPercent: percentDelta(current.revenue, previous.revenue),
        },
        productSold: {
          value: current.quantitySold,
          deltaPercent: percentDelta(current.quantitySold, previous.quantitySold),
        },
        stockAlerts: {
          value: alerting.length,
          outOfStock: alerting.filter((i) => i.tier === "OUT_OF_STOCK").length,
        },
      },
      health: { netMarginPercent, avgProductMarginPercent, prepYieldRatioPercent },
      sankey: { nodes, links },
      masterData: {
        categories: categoryCount,
        stockItems: stockItemCount,
        repacks: repackCount,
        prepItems: prepItemCount,
        products: productCount,
        suppliers: supplierCount,
      },
      inventorySummary: {
        totalValue: inventoryValue.total,
        rawValue: inventoryValue.raw,
        repackedValue: inventoryValue.repacked,
        preparedValue: inventoryValue.prepared,
        itemsTracked: stockItemCount,
        repackedOnHand: Math.round((packedTotal._sum.stok ?? 0) * 100) / 100,
        preparedOnHand: Math.round((preparedTotal._sum.stok ?? 0) * 100) / 100,
      },
      lowStock,
      recentPurchases,
      recentSalesImports,
    });
  } catch (error) {
    console.error("getDashboard error:", error);
    res.status(500).json({ message: "Failed to fetch dashboard data" });
  }
}
