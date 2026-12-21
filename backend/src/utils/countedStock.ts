import { InventoryItemType, Prisma } from "@prisma/client";
import { jakartaDay } from "./jakartaDate";

type Db = Prisma.TransactionClient;

const HALF_DAY_MS = 12 * 60 * 60 * 1000;

/** The last full trading day a stock count stands for: a count in the
 * morning is made before the day's sales, one in the evening after them.
 * Same rule as HPP aktual (services/materialUsage.ts). */
export function countedThroughDay(countedAt: Date): string {
  return jakartaDay(new Date(countedAt.getTime() - HALF_DAY_MS));
}

/** The last day whose sales an import can really hold: a report can claim
 * days that were still to come when it was made. */
export function lastSalesDay(imp: { periodEnd: Date; createdAt: Date }): string {
  return [jakartaDay(imp.periodEnd), jakartaDay(imp.createdAt)].sort()[0];
}

/** Answers "was this item counted after these sales?" */
export type IsCounted = (itemType: InventoryItemType, itemId: string) => boolean;

/**
 * Items that were physically counted once the sales up to `salesDay` had
 * happened. Those sales are already part of the counted number, so they
 * must not move that stock again, in either direction.
 */
export async function loadCountedSince(tx: Db, salesDay: string): Promise<IsCounted> {
  const opnames = await tx.stockOpname.findMany({
    where: { countedAt: { gte: new Date(salesDay) } },
    select: { id: true, countedAt: true, isComplete: true },
  });
  const after = opnames.filter((o) => countedThroughDay(o.countedAt) >= salesDay);
  if (after.length === 0) return () => false;
  if (after.some((o) => o.isComplete)) return () => true;

  const items = await tx.stockOpnameItem.findMany({
    where: { opnameId: { in: after.map((o) => o.id) } },
    select: { itemType: true, itemId: true },
  });
  const counted = new Set(items.map((i) => `${i.itemType}:${i.itemId}`));
  return (itemType, itemId) => counted.has(`${itemType}:${itemId}`);
}

/**
 * The day of a stock count that falls INSIDE a sales period, or null. Such
 * a period can't be posted correctly: part of its sales is already in the
 * count and part isn't, and the report doesn't say how much.
 */
export async function findCountInsidePeriod(
  tx: Db,
  periodStart: Date,
  periodEnd: Date
): Promise<string | null> {
  const firstDay = jakartaDay(periodStart);
  const lastDay = lastSalesDay({ periodEnd, createdAt: new Date() });
  const opnames = await tx.stockOpname.findMany({
    where: { countedAt: { gte: periodStart } },
    orderBy: { countedAt: "desc" },
    select: { countedAt: true },
  });
  return (
    opnames
      .map((o) => countedThroughDay(o.countedAt))
      .find((day) => day >= firstDay && day < lastDay) ?? null
  );
}

export function countInsidePeriodMessage(day: string): string {
  return (
    `Ada stok opname yang mencakup penjualan sampai ${day}, di tengah periode file ini. ` +
    `Ekspor ulang jadi dua file: sampai ${day}, dan mulai hari berikutnya. ` +
    `Dengan begitu stok yang sudah dihitung tidak terpotong lagi.`
  );
}
