/** Builds a display stock code like "BKU-KOP-001": a 3-letter tag
 * from the pack's category (or the source ingredient's name if no
 * category is set), a 3-letter tag from the pack name, and a
 * zero-padded sequence number (how many PackedStock rows already
 * exist). Purely cosmetic/human-readable — `id` remains the real
 * primary key, same convention as Transaction's orderId. */
export function buildPackedStockCode(
  categoryOrSourceName: string,
  packName: string,
  sequence: number
): string {
  const tag = (s: string) =>
    (s.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 3) || "PKD").padEnd(3, "X");
  const seq = String(sequence).padStart(3, "0");
  return `${tag(categoryOrSourceName)}-${tag(packName)}-${seq}`;
}
