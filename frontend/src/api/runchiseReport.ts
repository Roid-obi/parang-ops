import type { ParsedExtraSalesImport } from "../types/extraSales";
import type { ParsedSalesImport } from "../types/salesImport";

/** Runchise lists options without a group, unlike Majoo's Ekstra › Sub
 * Ekstra, so they all share this one. */
export const RUNCHISE_OPTION_GROUP = "Runchise";

/** Both halves of one "Daftar Penjualan" export — sent as the body of
 * POST /api/sales-imports/runchise. */
export interface ParsedRunchiseImport {
  sales: ParsedSalesImport;
  /** Null when no option was picked in the whole period. */
  extras: ParsedExtraSalesImport | null;
  cancelledQty: number;
  /** Lines selling more than one of a drink with options, for the person
   * importing to check (see optionsPerUnit). */
  linesToCheck: string[];
}

const REQUIRED_COLUMNS = [
  "No Penjualan",
  "Tanggal Penjualan",
  "Kategori Produk",
  "Nama Produk",
  "SKU Produk",
  "Qty produk",
  "Pengubah",
  "Kuantitas Tercancel",
  "Penjualan Kotor",
  "Penjualan Bersih",
  "Status",
] as const;

/** Any of these narrowed down means sales are missing from the file. */
const FILTERS = ["Kasir penjualan", "Status", "Order Type", "Jenis Pembayaran", "Grup Produk", "Nama Promo"];

const text = (cell: unknown) => {
  const value = String(cell ?? "").trim();
  return value === "-" ? "" : value;
};
const nameKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function isRunchiseReport(sheetRows: unknown[][]): boolean {
  return findHeader(sheetRows) !== -1;
}

function findHeader(sheetRows: unknown[][]) {
  return sheetRows.findIndex((row) => row?.includes("No Penjualan") && row.includes("Nama Produk"));
}

interface Line {
  product: string;
  sku: string;
  category: string;
  quantity: number;
  gross: number;
  net: number;
  options: { name: string; count: number }[];
}

function parseOptions(cell: unknown, where: string): Line["options"] {
  const value = text(cell);
  if (!value) return [];
  // Split only before the next "2x ", so a comma inside a name survives.
  return value.split(/,\s*(?=\d+\s*x\s)/i).map((part) => {
    const match = part.trim().match(/^(\d+)\s*x\s+(.+)$/i);
    if (!match) throw new Error(`Couldn't read the option "${part.trim()}" on ${where}. Nothing was imported.`);
    return { count: Number(match[1]), name: match[2].trim() };
  });
}

/** Spreads a group's net total over its lines in proportion to their gross,
 * in whole rupiah that add up exactly. */
function spreadNet(lines: Line[], net: number) {
  const gross = lines.reduce((sum, l) => sum + l.gross, 0);
  let grossSoFar = 0;
  let netSoFar = 0;
  for (const line of lines) {
    grossSoFar += line.gross;
    const upToHere = gross > 0 ? Math.round((net * grossSoFar) / gross) : 0;
    line.net = upToHere - netSoFar;
    netSoFar = upToHere;
  }
}

/**
 * Parses Runchise's "Daftar Penjualan" export (grouped "Per Item") into
 * one Sales Log import and one Ekstra import.
 *
 * - One row per item. Sale-level cells (number, date, status) are filled
 *   on the sale's first row only.
 * - "Penjualan Kotor" belongs to the item and already includes paid
 *   options, so options carry Rp 0 to not count twice.
 * - "Penjualan Bersih" covers a group of items: one per order type within
 *   a sale, written on the group's first row. It is spread over the group.
 * - Cancelled items have "Qty produk" 0 and used no stock.
 *
 * Throws rather than guesses: whatever this returns deducts stock.
 * Customer names and phone numbers in the file are never read.
 */
export function parseRunchiseSalesReport(fileName: string, sheetRows: unknown[][]): ParsedRunchiseImport {
  const headerIndex = findHeader(sheetRows);
  if (headerIndex === -1) throw new Error('This is not a Runchise "Daftar Penjualan" export.');

  const header = sheetRows[headerIndex].map(text);
  const missing = REQUIRED_COLUMNS.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    throw new Error(
      `This Runchise file is missing the column${missing.length > 1 ? "s" : ""} ${missing.join(", ")}. Export "Daftar Penjualan" grouped "Per Item".`
    );
  }
  const col = (name: (typeof REQUIRED_COLUMNS)[number]) => header.indexOf(name);

  const info = new Map(sheetRows.slice(0, headerIndex).map((row) => [text(row?.[0]), text(row?.[1])]));
  const period = (info.get("Periode") ?? "").match(/^(\d{4}-\d{2}-\d{2})\b.* - (\d{4}-\d{2}-\d{2})\b/);
  if (!period) throw new Error('Could not read the report\'s "Periode" row.');
  const [, periodStart, periodEnd] = period;
  for (const filter of FILTERS) {
    const value = info.get(filter);
    if (value && !/^semua\b/i.test(value)) {
      throw new Error(`This export is filtered (${filter}: ${value}), so sales are missing. Export it again with every filter on "Semua".`);
    }
  }

  const number = (row: unknown[], name: (typeof REQUIRED_COLUMNS)[number], rowNumber: number) => {
    const cell = row[col(name)];
    if (text(cell) === "") return 0;
    if (typeof cell !== "number" || !Number.isFinite(cell)) {
      throw new Error(`"${name}" on row ${rowNumber} is not a number ("${cell}"). Nothing was imported.`);
    }
    return cell;
  };

  const groups: { net: number; lines: Line[] }[] = [];
  let total: unknown[] | null = null;
  let totalRowNumber = 0;
  let saleNumber = "";
  let cancelledQty = 0;

  for (let i = headerIndex + 1; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    const rowNumber = i + 1;
    if (!row) continue;
    if (text(row[0]).toUpperCase() === "TOTAL") {
      total = row;
      totalRowNumber = rowNumber;
      break;
    }
    const product = text(row[col("Nama Produk")]);
    if (!product) {
      if (row.every((cell) => text(cell) === "")) continue;
      throw new Error(`Row ${rowNumber} has no product name. Nothing was imported.`);
    }

    const ownNumber = text(row[col("No Penjualan")]);
    if (ownNumber) saleNumber = ownNumber;
    if (!saleNumber) throw new Error(`Row ${rowNumber} doesn't belong to any sale. Nothing was imported.`);

    const status = text(row[col("Status")]);
    if (status && status !== "Dibayar") {
      throw new Error(
        `Sale ${saleNumber} has the status "${status}". Only paid sales ("Dibayar") can be read so far, so nothing was imported. Send this file to the developer.`
      );
    }
    const date = text(row[col("Tanggal Penjualan")]);
    if (date) {
      const day = date.split("/").reverse().join("-");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < periodStart || day > periodEnd) {
        throw new Error(`Sale ${saleNumber} is dated ${date}, outside the report's period. Nothing was imported.`);
      }
    }

    const startsGroup = ownNumber !== "" || text(row[col("Penjualan Bersih")]) !== "";
    if (startsGroup) groups.push({ net: number(row, "Penjualan Bersih", rowNumber), lines: [] });
    cancelledQty += number(row, "Kuantitas Tercancel", rowNumber);
    const quantity = number(row, "Qty produk", rowNumber);
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`${product} on row ${rowNumber} has a quantity of ${quantity}. Nothing was imported.`);
    }
    if (quantity === 0) continue;
    groups[groups.length - 1].lines.push({
      product,
      sku: text(row[col("SKU Produk")]),
      category: text(row[col("Kategori Produk")]),
      quantity,
      gross: number(row, "Penjualan Kotor", rowNumber),
      net: 0,
      options: parseOptions(row[col("Pengubah")], `row ${rowNumber}`),
    });
  }

  if (!total) throw new Error("This file has no TOTAL row, so it may be cut off. Export it again.");
  for (const group of groups) spreadNet(group.lines, group.net);
  const lines = groups.flatMap((group) => group.lines);
  if (lines.length === 0) throw new Error("This file has no sold items.");

  // What was read has to add up to the file's own TOTAL row.
  const sum = (value: (line: Line) => number) => lines.reduce((acc, line) => acc + value(line), 0);
  const gross = sum((l) => l.gross);
  const net = sum((l) => l.net);
  for (const [name, read] of [
    ["Penjualan Kotor", gross],
    ["Penjualan Bersih", net],
    ["Kuantitas Tercancel", cancelledQty],
  ] as const) {
    const expected = number(total, name, totalRowNumber);
    if (Math.abs(expected - read) >= 1) {
      throw new Error(`"${name}" adds up to ${read}, but the file's TOTAL row says ${expected}. Nothing was imported.`);
    }
  }

  const { multiplier, linesToCheck } = optionsPerUnit(lines);
  const totalQty = sum((l) => l.quantity);

  const products = new Map<string, ParsedSalesImport["rows"][number]>();
  const options = new Map<string, { name: string; quantity: number }>();
  for (const line of lines) {
    const key = nameKey(line.product);
    const row = products.get(key) ?? {
      productName: line.product,
      sku: line.sku,
      outlet: null,
      department: null,
      category: line.category || null,
      productType: null,
      quantitySold: 0,
      quantitySoldPercent: 0,
      salesRp: 0,
      salesPercent: 0,
      hpp: 0,
      refundQty: 0,
      refundRp: 0,
      hppRefund: 0,
      grossProfitRp: 0,
    };
    row.quantitySold += line.quantity;
    row.salesRp += line.net;
    products.set(key, row);

    for (const option of line.options) {
      const entry = options.get(nameKey(option.name)) ?? { name: option.name, quantity: 0 };
      entry.quantity += option.count * multiplier(line);
      options.set(nameKey(option.name), entry);
    }
  }
  for (const row of products.values()) {
    row.quantitySoldPercent = row.quantitySold / totalQty;
    row.salesPercent = net > 0 ? row.salesRp / net : 0;
  }
  const optionQty = [...options.values()].reduce((acc, o) => acc + o.quantity, 0);

  return {
    sales: {
      periodStart,
      periodEnd,
      totalPenjualan: net,
      totalLabaKotor: 0, // not in this report
      totalProdukTerjual: totalQty,
      fileName,
      rows: [...products.values()],
    },
    extras:
      options.size === 0
        ? null
        : {
            periodStart,
            periodEnd,
            totalPenjualan: 0,
            totalSubExtra: optionQty,
            totalRefund: 0,
            fileName,
            rows: [...options.values()].map((o) => ({
              subExtraName: o.name,
              extraName: RUNCHISE_OPTION_GROUP,
              quantity: o.quantity,
              quantityPercent: o.quantity / optionQty,
              salesRp: 0,
              salesPercent: 0,
              grossProfitRp: 0,
              refundQty: 0,
              refundRp: 0,
              hpp: 0,
              hppRefund: 0,
            })),
          },
    cancelledQty,
    linesToCheck,
  };
}

/**
 * For "2 Latte, 1x ICE" it is not documented whether the option count is
 * per drink or for the whole line. Options apply to every drink of a line,
 * so a line count must be a multiple of the quantity: one that isn't
 * proves the file counts per drink. Otherwise the counts are taken as line
 * totals. Either way such lines are returned for a person to check.
 */
function optionsPerUnit(lines: Line[]) {
  const several = lines.filter((l) => l.quantity > 1 && l.options.length > 0);
  const perDrink = several.some((l) => l.options.some((o) => o.count % l.quantity !== 0));
  const multiplier = (line: Line) => (perDrink ? line.quantity : 1);
  return {
    multiplier,
    linesToCheck: several.map(
      (l) =>
        `${l.quantity} ${l.product} → ${l.options.map((o) => `${o.count * multiplier(l)} ${o.name}`).join(", ")}`
    ),
  };
}

const jakartaDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(date);

/**
 * A day can be imported once, so a file made before that day was over
 * would lose its later sales for good. `madeAt` holds every hint of when
 * the file was made (its own creation time, when it was downloaded).
 */
export function assertPeriodFinished(periodEnd: string, madeAt: (Date | undefined)[]) {
  const tooEarly = madeAt.some((d) => d && !Number.isNaN(d.getTime()) && jakartaDay(d) <= periodEnd);
  if (tooEarly) {
    throw new Error(
      `This file was exported before ${periodEnd} was over, so later sales would be missing. Export it again the day after.`
    );
  }
}
