export type Period = "daily" | "weekly" | "monthly";

export interface PeriodRange {
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Monday of the week containing `date` (ISO week, Monday-start). */
function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 = Sunday, 1 = Monday, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDays(d, diffToMonday);
}

/**
 * Resolves a period keyword into a concrete date range, plus the
 * equivalent *previous* range for computing deltas ("+10.5% from
 * yesterday" etc). All ranges are `end`-exclusive-of-future, i.e.
 * `end` is "now" — today/this week/this month are still in progress.
 *
 *  - daily:   today 00:00 → now;      previous = yesterday 00:00 → 24h later
 *  - weekly:  this Monday 00:00 → now; previous = last Monday → this Monday
 *  - monthly: rolling last 30 days → now; previous = the 30 days before that
 *    (a rolling window rather than calendar-month, so "this month" is
 *    always a full comparable 30-day slice regardless of what day it is)
 */
export function getPeriodRange(period: Period, now: Date = new Date()): PeriodRange {
  if (period === "daily") {
    const start = startOfDay(now);
    const previousStart = addDays(start, -1);
    return { start, end: now, previousStart, previousEnd: start };
  }

  if (period === "weekly") {
    const start = startOfWeek(now);
    const previousStart = addDays(start, -7);
    return { start, end: now, previousStart, previousEnd: start };
  }

  // monthly
  const start = addDays(startOfDay(now), -29);
  const previousStart = addDays(start, -30);
  return { start, end: now, previousStart, previousEnd: start };
}

export function percentDelta(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
