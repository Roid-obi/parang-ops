import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { jakartaDay, shiftMonth } from "../utils/jakartaDate";
import {
  getInventoryBreakdown,
  InventoryBreakdown,
  InventoryCategoryValue,
} from "./inventoryValue";

/* Nilai Persediaan per date. Stock only changes through this API, so the
 * value saved just before a day's first change is also the value at the
 * end of every day since the previous change. That needs no nightly job,
 * and days without a row are not gaps. */

/** The last day this server instance has made sure is saved. */
let savedDay: string | null = null;

export async function recordDailySnapshot() {
  const today = jakartaDay(new Date());
  if (savedDay === today) return;

  const day = new Date(today);
  if (!(await prisma.inventorySnapshot.findUnique({ where: { day }, select: { day: true } }))) {
    const { value, byCategory } = await getInventoryBreakdown();
    await prisma.inventorySnapshot.createMany({
      data: {
        day,
        raw: value.raw,
        repacked: value.repacked,
        prepared: value.prepared,
        byCategory: byCategory as unknown as Prisma.InputJsonValue,
      },
      // Another request saved it first, before its own change.
      skipDuplicates: true,
    });
  }
  savedDay = today;
}

export interface MonthInventory {
  breakdown: InventoryBreakdown;
  /** NOW_NO_HISTORY = the month is over, but nothing was saved that far
   * back, so this is today's value instead. */
  basis: "NOW" | "MONTH_END" | "NOW_NO_HISTORY";
}

/** The value at the end of a "YYYY-MM", or now for the running month. */
export async function getInventoryForMonth(month: string): Promise<MonthInventory> {
  const nextMonth = new Date(`${shiftMonth(month, 1)}-01`);
  if (nextMonth > new Date(jakartaDay(new Date()))) {
    return { breakdown: await getInventoryBreakdown(), basis: "NOW" };
  }

  const [first, closing] = await Promise.all([
    prisma.inventorySnapshot.findFirst({ orderBy: { day: "asc" }, select: { day: true } }),
    prisma.inventorySnapshot.findFirst({
      where: { day: { gte: nextMonth } },
      orderBy: { day: "asc" },
    }),
  ]);
  // Changes made before the first row was saved are unknown.
  if (!first || first.day > nextMonth) {
    return { breakdown: await getInventoryBreakdown(), basis: "NOW_NO_HISTORY" };
  }
  // Nothing has changed since the month ended.
  if (!closing) return { breakdown: await getInventoryBreakdown(), basis: "MONTH_END" };

  const { raw, repacked, prepared } = closing;
  return {
    breakdown: {
      value: { raw, repacked, prepared, total: raw + repacked + prepared },
      byCategory: closing.byCategory as unknown as InventoryCategoryValue[],
    },
    basis: "MONTH_END",
  };
}
