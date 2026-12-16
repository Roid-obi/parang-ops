const DAY_MS = 24 * 60 * 60 * 1000;
const JAKARTA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

/** The calendar day in Jakarta, as "YYYY-MM-DD". */
export function jakartaDay(date: Date): string {
  return JAKARTA_DAY.format(date);
}

/** Whole calendar days from one "YYYY-MM-DD" to another. */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(toDay) - Date.parse(fromDay)) / DAY_MS);
}

/** The "YYYY-MM" that comes `offset` months after (or before) another. */
export function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

/** First to last moment (inclusive) of a "YYYY-MM" in Jakarta. Also right
 * for purchase dates, which are stored as midnight UTC. */
export function jakartaMonthRange(month: string): { from: Date; to: Date } {
  const start = (m: string) => new Date(`${m}-01T00:00:00+07:00`);
  return { from: start(month), to: new Date(start(shiftMonth(month, 1)).getTime() - 1) };
}
