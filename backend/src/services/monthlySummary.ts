import prisma from "../prismaClient";
import { daysBetween, jakartaDay, jakartaMonthRange, shiftMonth } from "../utils/jakartaDate";
import { getInventoryForMonth, MonthInventory } from "./inventoryHistory";
import { getPurchaseTotals } from "./purchaseTotals";
import { getRestockList } from "./restockList";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Majoo sales imported for a month. `total` is only given when the
 * imports cover every day of it once, so it can be set against the
 * month's takings. */
export interface MonthSales {
  /** Net of refunds: products plus sub-extras. Null = see `daysCovered`. */
  total: number | null;
  daysInMonth: number;
  daysCovered: number;
  /** Imports whose periods share days, so adding them would count twice. */
  overlapping: boolean;
}

export interface MonthlySummary {
  /** "YYYY-MM" */
  month: string;
  monthEnded: boolean;
  /** Nilai Persediaan at the end of the month (or now, see `basis`). */
  stock: { value: number; basis: MonthInventory["basis"] };
  purchases: { total: number; transactionCount: number };
  sales: MonthSales;
  /** Stock alerts as of now. */
  restock: { outOfStock: number; lowStock: number };
}

const dayAfter = (day: string) => new Date(new Date(day).getTime() + DAY_MS).toISOString().slice(0, 10);

/** Imports that lie wholly inside the month: one that sticks out can't be
 * split by day. */
async function getMonthSales(month: string): Promise<MonthSales> {
  const firstDay = `${month}-01`;
  const lastDay = new Date(new Date(`${shiftMonth(month, 1)}-01`).getTime() - DAY_MS)
    .toISOString()
    .slice(0, 10);
  const daysInMonth = daysBetween(firstDay, lastDay) + 1;
  const overlapping = { periodStart: { lte: new Date(lastDay) }, periodEnd: { gte: new Date(firstDay) } };
  const period = { id: true, periodStart: true, periodEnd: true, createdAt: true } as const;
  const [salesImports, extraImports] = await Promise.all([
    prisma.salesImport.findMany({ where: overlapping, select: period }),
    prisma.extraSalesImport.findMany({ where: overlapping, select: period }),
  ]);
  const inMonth = (imports: typeof salesImports) =>
    imports
      .map((i) => ({
        id: i.id,
        start: jakartaDay(i.periodStart),
        // A report can claim days that were still to come when it was made.
        end: [jakartaDay(i.periodEnd), jakartaDay(i.createdAt)].sort()[0],
      }))
      .filter((i) => i.start >= firstDay && i.end <= lastDay);
  const sales = inMonth(salesImports);
  const extras = inMonth(extraImports);

  const covered = new Set<string>();
  let claimed = 0;
  for (const { start, end } of sales) {
    for (let day = start; day <= end; day = dayAfter(day)) {
      covered.add(day);
      claimed++;
    }
  }
  const result = { daysInMonth, daysCovered: covered.size, overlapping: claimed > covered.size };
  if (result.overlapping || covered.size < daysInMonth) return { total: null, ...result };

  const net = { _sum: { salesRp: true, refundRp: true } } as const;
  const [salesSum, extraSum] = await Promise.all([
    prisma.salesImportRow.aggregate({ where: { importId: { in: sales.map((i) => i.id) } }, ...net }),
    prisma.extraSalesImportRow.aggregate({ where: { importId: { in: extras.map((i) => i.id) } }, ...net }),
  ]);
  const total =
    (salesSum._sum.salesRp ?? 0) - (salesSum._sum.refundRp ?? 0) +
    (extraSum._sum.salesRp ?? 0) - (extraSum._sum.refundRp ?? 0);
  return { total, ...result };
}

/**
 * The month's figures Kopi Parang Keuangan asks for at Tutup Buku. Read
 * only; Keuangan decides what to save, and never adds them to cash.
 */
export async function getMonthlySummary(month: string): Promise<MonthlySummary> {
  const { from, to } = jakartaMonthRange(month);
  const [inventory, purchases, sales, restock] = await Promise.all([
    getInventoryForMonth(month),
    getPurchaseTotals(from, to),
    getMonthSales(month),
    getRestockList(),
  ]);
  const outOfStock = restock.filter((item) => item.tier === "OUT_OF_STOCK").length;
  return {
    month,
    monthEnded: to < new Date(),
    stock: { value: inventory.breakdown.value.total, basis: inventory.basis },
    purchases: { total: purchases.total, transactionCount: purchases.transactionCount },
    sales,
    restock: { outOfStock, lowStock: restock.length - outOfStock },
  };
}
