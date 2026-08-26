import prisma from "../prismaClient";

function codeFromName(name: string, length: number): string {
  const cleaned = name.replace(/[^a-zA-Z]/g, "").toUpperCase();
  return (cleaned.padEnd(length, "X")).slice(0, length);
}

function formatDateYYMMDD(date: Date): string {
  const yy = String(date.getFullYear()).slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

/**
 * Generates a human-readable, guaranteed-unique batch code:
 *   {CategoryCode}-{ItemCode}-{YYMMDD}-{sequence:3digits}
 *   e.g. BKU-KOP-260715-001
 * Uniqueness is enforced by the DB's unique constraint on
 * Batch.stockId, not just this convention — a collision is a hard
 * error (retry with next sequence), never a silent overwrite.
 */
export async function generateStockId(
  category: string,
  itemName: string,
  date: Date = new Date()
): Promise<string> {
  const categoryCode = codeFromName(category, 3);
  const itemCode = codeFromName(itemName, 3);
  const dateCode = formatDateYYMMDD(date);
  const prefix = `${categoryCode}-${itemCode}-${dateCode}-`;

  const existingCount = await prisma.batch.count({
    where: { stockId: { startsWith: prefix } },
  });

  let sequence = existingCount + 1;
  let candidate = `${prefix}${String(sequence).padStart(3, "0")}`;

  // Defensive retry loop in case of a race between count() and create()
  // — the DB unique constraint is the real guarantee, this just avoids
  // an unnecessary error on the common case.
  while (await prisma.batch.findUnique({ where: { stockId: candidate } })) {
    sequence += 1;
    candidate = `${prefix}${String(sequence).padStart(3, "0")}`;
  }

  return candidate;
}
