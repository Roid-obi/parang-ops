/** "December 2026" for a whole month, "03 Dec 2026" for one day, otherwise
 * "01 Dec – 07 Dec 2026". Import periods are stored as midnight UTC. */
export function formatPeriodLabel(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  const fullDate = { day: "2-digit", month: "short", year: "numeric" } as const;

  if (startIso.slice(0, 10) === endIso.slice(0, 10)) return format(start, fullDate);

  const sameMonth = startIso.slice(0, 7) === endIso.slice(0, 7);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  if (sameMonth && start.getUTCDate() === 1 && end.getUTCDate() === lastDay) {
    return format(start, { month: "long", year: "numeric" });
  }
  return `${format(start, { day: "2-digit", month: "short" })} – ${format(end, fullDate)}`;
}
