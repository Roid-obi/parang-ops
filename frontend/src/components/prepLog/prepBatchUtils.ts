import { PrepBatch, PrepBatchRef } from "../../types/prepLog";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const SHORT_MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** YYYY-MM-DD for a (year, 1–12 month, day) — no Date/timezone involved. */
export function ymd(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

/** "1–7 Mar", or "28 Feb – 6 Mar" when the range crosses months. */
export function formatBatchRange(b: Pick<PrepBatchRef, "startDate" | "endDate">) {
  const [sy, sm, sd] = b.startDate.split("-").map(Number);
  const [ey, em, ed] = b.endDate.split("-").map(Number);
  if (sy === ey && sm === em) {
    return sd === ed ? `${sd} ${SHORT_MONTHS[sm - 1]}` : `${sd}–${ed} ${SHORT_MONTHS[em - 1]}`;
  }
  const yearSuffix = sy !== ey ? ` ${sy}` : "";
  return `${sd} ${SHORT_MONTHS[sm - 1]}${yearSuffix} – ${ed} ${SHORT_MONTHS[em - 1]}${sy !== ey ? ` ${ey}` : ""}`;
}

/**
 * Suggested dates for the next batch: the day after the latest batch
 * ends (or the 1st if there's none), running 7 days, both clamped to
 * the month. Only a starting point — the user can type anything.
 */
export function defaultNewBatchRange(year: number, month: number, batches: PrepBatch[]) {
  const last = daysInMonth(year, month);
  let startDay = 1;
  const latest = batches
    .filter((b) => b.endDate.startsWith(`${year}-${pad(month)}-`))
    .map((b) => Number(b.endDate.slice(8, 10)))
    .sort((a, b) => b - a)[0];
  if (latest) startDay = Math.min(latest + 1, last);
  const endDay = Math.min(startDay + 6, last);
  return { startDate: ymd(year, month, startDay), endDate: ymd(year, month, endDay) };
}
