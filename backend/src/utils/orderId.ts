/** Builds a display order ID like "#ORD-20261127-0142": today's date
 * plus a 4-digit sequence number (how many transactions have already
 * been recorded today). Purely cosmetic/human-readable — `id` remains
 * the real primary key. */
export function buildOrderId(sequenceToday: number, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const seq = String(sequenceToday).padStart(4, "0");
  return `#ORD-${y}${m}${d}-${seq}`;
}

/** Start of today (local time), for counting how many transactions
 * have already been recorded today. */
export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
