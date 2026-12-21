import { Request, Response } from "express";
import prisma from "../prismaClient";
import { getInventoryValue } from "../services/inventoryValue";
import { getPurchaseTotals } from "../services/purchaseTotals";
import { describeWasteReason } from "../utils/wasteReason";

/**
 * Powers the "Laporan Mutasi Bahan" report page — the single place that
 * consolidates ingredient in/out movement across the 3 mechanisms that
 * already exist independently elsewhere in the app:
 *   - Purchase (Stock Purchase page)               → money IN
 *   - Transaction (Sales Log; SALE/WASTE/INTERNAL/CALIBRATION) → bahan OUT
 *   - InventoryAdjustment (Usage Log/Waste Log; USAGE/WASTE)   → bahan OUT
 * plus RawIngredientStockEvent ADJUSTMENT rows (stock opname), which are
 * deliberately kept OUT of the two headline totals below (they're a
 * bookkeeping correction, not a real purchase or a real consumption
 * event) and reported as their own separate figure instead.
 */

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

/** Defaults to the current calendar month when startDate/endDate aren't given. */
function parseDateRange(req: Request): { start: Date; end: Date } {
  const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
  if (startDate && endDate) {
    return { start: startOfDay(new Date(startDate)), end: endOfDay(new Date(endDate)) };
  }
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: startOfDay(start), end: endOfDay(end) };
}

const OUTFLOW_LABELS: Record<string, string> = {
  SALE: "Sales COGS",
  WASTE: "Waste",
  USAGE_INTERNAL: "Internal Usage",
  CALIBRATION: "Calibration",
};

async function loadOutflowBreakdown(start: Date, end: Date) {
  const [saleAgg, wasteTxAgg, wasteAdjAgg, internalTxAgg, usageAdjAgg, calibAgg] = await Promise.all([
    prisma.transaction.aggregate({
      where: { category: "SALE", createdAt: { gte: start, lte: end } },
      _sum: { cogsAmount: true },
    }),
    prisma.transaction.aggregate({
      where: { category: "WASTE", createdAt: { gte: start, lte: end } },
      _sum: { cogsAmount: true },
    }),
    prisma.inventoryAdjustment.aggregate({
      where: { category: "WASTE", createdAt: { gte: start, lte: end } },
      _sum: { cost: true },
    }),
    prisma.transaction.aggregate({
      where: { category: "INTERNAL", createdAt: { gte: start, lte: end } },
      _sum: { cogsAmount: true },
    }),
    prisma.inventoryAdjustment.aggregate({
      where: { category: "USAGE", createdAt: { gte: start, lte: end } },
      _sum: { cost: true },
    }),
    prisma.transaction.aggregate({
      where: { category: "CALIBRATION", createdAt: { gte: start, lte: end } },
      _sum: { cogsAmount: true },
    }),
  ]);

  const values: Record<string, number> = {
    SALE: saleAgg._sum.cogsAmount ?? 0,
    WASTE: (wasteTxAgg._sum.cogsAmount ?? 0) + (wasteAdjAgg._sum.cost ?? 0),
    USAGE_INTERNAL: (internalTxAgg._sum.cogsAmount ?? 0) + (usageAdjAgg._sum.cost ?? 0),
    CALIBRATION: calibAgg._sum.cogsAmount ?? 0,
  };
  const total = Object.values(values).reduce((a, b) => a + b, 0);

  const breakdown = Object.entries(values).map(([key, value]) => ({
    key,
    label: OUTFLOW_LABELS[key],
    value,
    percent: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
  }));

  return { breakdown, total };
}

const MANUAL_EVENT_SELECT = {
  rawIngredientId: true,
  quantityDelta: true,
  costDelta: true,
  createdAt: true,
} as const;

/** Waste and internal usage of a raw item are saved twice: as an
 * InventoryAdjustment and as an ADJUSTMENT stock event. The report already
 * lists the first, so the twin event would count the same goods again.
 * Nothing links the two, but they are written together, moments apart. */
async function withoutLoggedUsage<
  T extends { rawIngredientId: string; quantityDelta: number; costDelta: number; createdAt: Date },
>(events: T[]): Promise<T[]> {
  const taken = events.filter((e) => e.quantityDelta < 0);
  if (taken.length === 0) return events;
  const WINDOW_MS = 5000;
  const times = taken.map((e) => e.createdAt.getTime());
  const logged = await prisma.inventoryAdjustment.findMany({
    where: {
      itemType: "RAW",
      createdAt: {
        gte: new Date(times.reduce((a, b) => Math.min(a, b)) - WINDOW_MS),
        lte: new Date(times.reduce((a, b) => Math.max(a, b)) + WINDOW_MS),
      },
    },
    select: { rawIngredientId: true, quantity: true, cost: true, createdAt: true },
  });
  const twins = new Set<T>();
  for (const adj of logged) {
    const twin = taken.find(
      (e) =>
        !twins.has(e) &&
        e.rawIngredientId === adj.rawIngredientId &&
        e.quantityDelta === -adj.quantity &&
        // -0 and 0 are the same amount.
        e.costDelta + adj.cost === 0 &&
        Math.abs(e.createdAt.getTime() - adj.createdAt.getTime()) <= WINDOW_MS
    );
    if (twin) twins.add(twin);
  }
  return events.filter((e) => !twins.has(e));
}

async function loadStockAdjustmentTotal(start: Date, end: Date) {
  const rows = await prisma.rawIngredientStockEvent.findMany({
    where: { type: "ADJUSTMENT", createdAt: { gte: start, lte: end } },
    select: MANUAL_EVENT_SELECT,
  }).then(withoutLoggedUsage);
  let up = 0;
  let down = 0;
  for (const row of rows) {
    if (row.costDelta >= 0) up += row.costDelta;
    else down += row.costDelta;
  }
  return { up, down, net: up + down };
}

/**
 * GET /api/reports/ingredient-movement/summary?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export async function getMovementSummary(req: Request, res: Response) {
  try {
    const { start, end } = parseDateRange(req);

    const [purchaseTotals, outflow, stockAdjustment, inventoryValue] = await Promise.all([
      getPurchaseTotals(start, end),
      loadOutflowBreakdown(start, end),
      loadStockAdjustmentTotal(start, end),
      getInventoryValue(),
    ]);

    const totalPemasukan = purchaseTotals.total;
    const totalPengeluaran = outflow.total;

    res.json({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      totalPemasukan,
      totalPengeluaran,
      net: totalPemasukan - totalPengeluaran,
      breakdown: outflow.breakdown,
      stockAdjustment,
      endingStockValue: inventoryValue.total,
    });
  } catch (error) {
    console.error("getMovementSummary error:", error);
    res.status(500).json({ message: "Failed to fetch ingredient movement summary" });
  }
}

interface LedgerRow {
  id: string;
  date: string;
  type: "PURCHASE" | "SALE" | "WASTE" | "USAGE_INTERNAL" | "CALIBRATION" | "STOCK_ADJUSTMENT";
  itemName: string;
  quantity?: number;
  unit?: string;
  amount: number;
  note?: string;
  recordedBy?: string;
}

function adjustmentItemNameAndUnit(adj: {
  itemType: string;
  rawIngredient?: { namaBahan: string; satuan: string } | null;
  packedStock?: { packName: string; weightUnit: string } | null;
  preparedIngredient?: { name: string; satuan: string } | null;
}): { name: string; unit: string } {
  if (adj.itemType === "RAW" && adj.rawIngredient) {
    return { name: adj.rawIngredient.namaBahan, unit: adj.rawIngredient.satuan };
  }
  if (adj.itemType === "PACKED" && adj.packedStock) {
    return { name: adj.packedStock.packName, unit: adj.packedStock.weightUnit };
  }
  if (adj.itemType === "PREPARED" && adj.preparedIngredient) {
    return { name: adj.preparedIngredient.name, unit: adj.preparedIngredient.satuan };
  }
  return { name: "Unknown", unit: "" };
}

const LEDGER_CATEGORIES = [
  "PURCHASE",
  "SALE",
  "WASTE",
  "USAGE_INTERNAL",
  "CALIBRATION",
  "STOCK_ADJUSTMENT",
] as const;
type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

async function loadPurchaseRows(start: Date, end: Date): Promise<LedgerRow[]> {
  const rows = await prisma.purchase.findMany({
    where: { purchasedAt: { gte: start, lte: end } },
    orderBy: { purchasedAt: "desc" },
  });
  return rows.map((p) => ({
    id: p.id,
    date: p.purchasedAt.toISOString(),
    type: "PURCHASE",
    itemName: p.supplier,
    amount: p.totalPrice,
    note: `Purchased by ${p.purchasedBy}`,
    recordedBy: p.purchasedBy,
  }));
}

async function loadTransactionRows(
  start: Date,
  end: Date,
  category: "SALE" | "WASTE" | "INTERNAL" | "CALIBRATION",
  type: LedgerRow["type"]
): Promise<LedgerRow[]> {
  const rows = await prisma.transaction.findMany({
    where: { category, createdAt: { gte: start, lte: end } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((t) => ({
    id: t.id,
    date: t.createdAt.toISOString(),
    type,
    itemName: t.menuName,
    quantity: t.quantity,
    amount: t.cogsAmount,
    note: describeWasteReason(t.wasteReason, t.notes) ?? t.orderId,
  }));
}

async function loadInventoryAdjustmentRows(
  start: Date,
  end: Date,
  category: "USAGE" | "WASTE",
  type: LedgerRow["type"]
): Promise<LedgerRow[]> {
  const rows = await prisma.inventoryAdjustment.findMany({
    where: { category, createdAt: { gte: start, lte: end } },
    include: { rawIngredient: true, packedStock: true, preparedIngredient: true },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((adj) => {
    const { name, unit } = adjustmentItemNameAndUnit(adj);
    return {
      id: adj.id,
      date: adj.createdAt.toISOString(),
      type,
      itemName: name,
      quantity: adj.quantity,
      unit,
      amount: adj.cost,
      note: describeWasteReason(adj.wasteReason, adj.reason) ?? undefined,
      recordedBy: adj.recordedBy,
    };
  });
}

async function loadStockAdjustmentRows(start: Date, end: Date): Promise<LedgerRow[]> {
  const rows = await prisma.rawIngredientStockEvent.findMany({
    where: { type: "ADJUSTMENT", createdAt: { gte: start, lte: end } },
    include: { rawIngredient: true },
    orderBy: { createdAt: "desc" },
  }).then(withoutLoggedUsage);
  return rows.map((ev) => ({
    id: ev.id,
    date: ev.createdAt.toISOString(),
    type: "STOCK_ADJUSTMENT",
    itemName: ev.rawIngredient.namaBahan,
    quantity: ev.quantityDelta,
    unit: ev.rawIngredient.satuan,
    amount: ev.costDelta,
    note: ev.note ?? undefined,
    recordedBy: ev.recordedBy,
  }));
}

/**
 * GET /api/reports/ingredient-movement/ledger
 *   ?startDate=&endDate=&category=<LedgerCategory>&search=&page=&pageSize=
 */
export async function getMovementLedger(req: Request, res: Response) {
  try {
    const { start, end } = parseDateRange(req);
    const categoryParam = req.query.category as string | undefined;
    const category =
      categoryParam && (LEDGER_CATEGORIES as readonly string[]).includes(categoryParam)
        ? (categoryParam as LedgerCategory)
        : undefined;
    const search = ((req.query.search as string) ?? "").trim().toLowerCase();
    const page = Math.max(1, parseInt((req.query.page as string) ?? "1", 10) || 1);
    const pageSize = Math.min(1000, Math.max(1, parseInt((req.query.pageSize as string) ?? "50", 10) || 50));

    const wantsAll = !category;
    const loaders: Promise<LedgerRow[]>[] = [];

    if (wantsAll || category === "PURCHASE") loaders.push(loadPurchaseRows(start, end));
    if (wantsAll || category === "SALE") loaders.push(loadTransactionRows(start, end, "SALE", "SALE"));
    if (wantsAll || category === "WASTE") {
      loaders.push(loadTransactionRows(start, end, "WASTE", "WASTE"));
      loaders.push(loadInventoryAdjustmentRows(start, end, "WASTE", "WASTE"));
    }
    if (wantsAll || category === "USAGE_INTERNAL") {
      loaders.push(loadTransactionRows(start, end, "INTERNAL", "USAGE_INTERNAL"));
      loaders.push(loadInventoryAdjustmentRows(start, end, "USAGE", "USAGE_INTERNAL"));
    }
    if (wantsAll || category === "CALIBRATION") loaders.push(loadTransactionRows(start, end, "CALIBRATION", "CALIBRATION"));
    if (wantsAll || category === "STOCK_ADJUSTMENT") loaders.push(loadStockAdjustmentRows(start, end));

    const results = await Promise.all(loaders);
    let rows = results.flat();

    if (search) {
      rows = rows.filter(
        (r) => r.itemName.toLowerCase().includes(search) || (r.note ?? "").toLowerCase().includes(search)
      );
    }

    rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const total = rows.length;
    const startIdx = (page - 1) * pageSize;
    const paged = rows.slice(startIdx, startIdx + pageSize);

    res.json({ rows: paged, total, page, pageSize });
  } catch (error) {
    console.error("getMovementLedger error:", error);
    res.status(500).json({ message: "Failed to fetch ingredient movement ledger" });
  }
}
