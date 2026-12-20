import prisma from "../prismaClient";
import { daysBetween, jakartaDay } from "../utils/jakartaDate";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far from the start or end of the month a count may be and still
 * stand for it. Counts are weekly. */
const BOUNDARY_DAYS = 7;

interface CountPoint {
  countedAt: Date;
  /** Nilai Persediaan right after the count. */
  value: number;
}

export interface TheoreticalUsage {
  /** Recipe cost of everything sold, from the sales ledger. */
  cost: number;
  /** Net sales, products not linked to a recipe included. */
  revenue: number;
  /** Products and options sold that have no recipe here, so cost Rp 0. */
  unmappedCount: number;
  /** Sold products with an ingredient that had no price when imported. */
  unpricedCount: number;
}

export type MaterialUsage =
  | {
      ready: false;
      /** The one complete count there is so far. Null = none. */
      firstCountedAt: Date | null;
    }
  | {
      ready: true;
      opening: CountPoint;
      closing: CountPoint;
      /** The trading days the two counts enclose, "YYYY-MM-DD". */
      period: { firstDay: string; lastDay: string };
      /** Bought between the two counts. */
      purchases: number;
      /** HPP aktual: opening + purchases - closing. */
      actual: number;
      /** Goods counted without a known price, in either count. */
      unpricedItemCount: number;
      /** Null = no sales import falls between the two counts. */
      theoretical: TheoreticalUsage | null;
      daysWithoutImport: number;
    };

/** The last full trading day a count stands for: a count in the morning
 * comes before that day's sales, one later in the day after them. */
function lastDayBefore(countedAt: Date): string {
  return jakartaDay(new Date(countedAt.getTime() - DAY_MS / 2));
}

/** The complete counts that stand for the start and end of the month: the
 * ones closest to each, or the first and last within the month. The same
 * count closes one month and opens the next, so months leave no gap. */
async function findCounts(from: Date, to: Date) {
  const margin = BOUNDARY_DAYS * DAY_MS;
  const counts = await prisma.stockOpname.findMany({
    where: {
      isComplete: true,
      countedAt: {
        gte: new Date(from.getTime() - margin),
        lte: new Date(to.getTime() + margin),
      },
    },
    orderBy: { countedAt: "asc" },
    select: { id: true, countedAt: true, valueAfter: true },
  });

  const closestTo = (moment: Date) =>
    counts
      .map((count) => ({
        count,
        distance: Math.abs(count.countedAt.getTime() - moment.getTime()),
      }))
      .filter(({ distance }) => distance <= margin)
      .sort((a, b) => a.distance - b.distance)[0]?.count;
  const within = counts.filter((c) => c.countedAt >= from && c.countedAt <= to);

  return {
    opening: closestTo(from) ?? within[0],
    closing: closestTo(to) ?? within.at(-1),
  };
}

/** What was bought after one count and before the other. Purchases only
 * have a date, so on the day of a count the moment they were entered
 * decides which side they are on. */
async function getPurchasesBetween(opening: Date, closing: Date): Promise<number> {
  const openingDay = jakartaDay(opening);
  const closingDay = jakartaDay(closing);
  const purchases = await prisma.purchase.findMany({
    where: {
      purchasedAt: {
        gte: new Date(new Date(openingDay).getTime() - DAY_MS),
        lte: new Date(new Date(closingDay).getTime() + DAY_MS),
      },
    },
    select: { purchasedAt: true, createdAt: true, totalPrice: true },
  });

  const isBefore = (p: (typeof purchases)[number], count: Date, countDay: string) => {
    const day = jakartaDay(p.purchasedAt);
    return day < countDay || (day === countDay && p.createdAt <= count);
  };
  return purchases
    .filter((p) => !isBefore(p, opening, openingDay) && isBefore(p, closing, closingDay))
    .reduce((sum, p) => sum + p.totalPrice, 0);
}

/**
 * Recipe cost of what was sold from `firstDay` to `lastDay`. An import is
 * one total for its whole period and can't be split, so one that sticks
 * out on either side is left out and its days count as days without
 * import.
 */
async function getTheoreticalUsage(firstDay: string, lastDay: string) {
  const period = { id: true, periodStart: true, periodEnd: true, createdAt: true } as const;
  const overlapping = {
    periodStart: { lte: new Date(lastDay) },
    periodEnd: { gte: new Date(firstDay) },
  };
  const [salesImports, extraImports] = await Promise.all([
    prisma.salesImport.findMany({ where: overlapping, select: period }),
    prisma.extraSalesImport.findMany({ where: overlapping, select: period }),
  ]);

  const inRange = (imports: typeof salesImports) =>
    imports
      .map((i) => ({
        id: i.id,
        start: jakartaDay(i.periodStart),
        // A report can claim days that were still to come when it was made.
        end: [jakartaDay(i.periodEnd), jakartaDay(i.createdAt)].sort()[0],
      }))
      .filter((i) => i.start >= firstDay && i.end <= lastDay);
  const sales = inRange(salesImports);
  const extras = inRange(extraImports);

  const covered = new Set<string>();
  for (const { start, end } of sales) {
    for (let day = start; day <= end; ) {
      covered.add(day);
      day = new Date(new Date(day).getTime() + DAY_MS).toISOString().slice(0, 10);
    }
  }
  const daysWithoutImport = Math.max(0, daysBetween(firstDay, lastDay) + 1 - covered.size);
  if (sales.length === 0) return { theoretical: null, daysWithoutImport };

  const transaction = {
    select: {
      cogsAmount: true,
      menuName: true,
      ingredients: { where: { costAtUse: 0, quantity: { gt: 0 } }, select: { id: true }, take: 1 },
    },
  };
  const [salesRows, extraRows] = await Promise.all([
    prisma.salesImportRow.findMany({
      where: { importId: { in: sales.map((i) => i.id) } },
      select: { productName: true, quantitySold: true, salesRp: true, refundRp: true, transaction },
    }),
    prisma.extraSalesImportRow.findMany({
      where: { importId: { in: extras.map((i) => i.id) } },
      select: {
        extraName: true,
        subExtraName: true,
        quantity: true,
        salesRp: true,
        refundRp: true,
        transaction,
      },
    }),
  ]);
  const rows = [
    ...salesRows.map((r) => ({ ...r, name: r.productName, sold: r.quantitySold })),
    ...extraRows.map((r) => ({
      ...r,
      name: `${r.extraName} › ${r.subExtraName}`,
      sold: r.quantity,
    })),
  ];

  const theoretical: TheoreticalUsage = {
    cost: rows.reduce((sum, r) => sum + (r.transaction?.cogsAmount ?? 0), 0),
    revenue: rows.reduce((sum, r) => sum + r.salesRp - r.refundRp, 0),
    unmappedCount: new Set(rows.filter((r) => r.sold > 0 && !r.transaction).map((r) => r.name))
      .size,
    unpricedCount: new Set(
      rows.flatMap((r) => (r.transaction?.ingredients.length ? [r.transaction.menuName] : []))
    ).size,
  };
  return { theoretical, daysWithoutImport };
}

/**
 * HPP aktual and teoritis for a month. Stock value is only certain at a
 * complete stock opname, so both run from the count that stands for the
 * start of the month to the one that stands for its end (or the latest
 * one so far), not exactly from the 1st to the last day.
 */
export async function getMaterialUsage(from: Date, to: Date): Promise<MaterialUsage> {
  const { opening, closing } = await findCounts(from, to);
  if (!opening || !closing || opening.countedAt >= closing.countedAt) {
    return { ready: false, firstCountedAt: (opening ?? closing)?.countedAt ?? null };
  }

  const openingDay = lastDayBefore(opening.countedAt);
  const firstDay = new Date(new Date(openingDay).getTime() + DAY_MS).toISOString().slice(0, 10);
  const lastDay = lastDayBefore(closing.countedAt);
  const [purchases, unpriced, { theoretical, daysWithoutImport }] = await Promise.all([
    getPurchasesBetween(opening.countedAt, closing.countedAt),
    prisma.stockOpnameItem.findMany({
      where: { opnameId: { in: [opening.id, closing.id] }, hasPrice: false },
      distinct: ["itemType", "itemId"],
      select: { itemId: true },
    }),
    getTheoreticalUsage(firstDay, lastDay),
  ]);

  return {
    ready: true,
    opening: { countedAt: opening.countedAt, value: opening.valueAfter },
    closing: { countedAt: closing.countedAt, value: closing.valueAfter },
    period: { firstDay, lastDay },
    purchases,
    actual: opening.valueAfter + purchases - closing.valueAfter,
    unpricedItemCount: unpriced.length,
    theoretical,
    daysWithoutImport,
  };
}
