import { API_URL } from "./config";
import { StockPosting } from "../utils/stockPosting";
// xlsx (~400 KB) is imported on demand in parseSalesReportFile, so
// it only downloads when someone actually imports a sales report.
import {
  ParsedSalesImport,
  SalesImportDetail,
  SalesImportRow,
  SalesImportSummary,
} from "../types/salesImport";
import {
  assertPeriodFinished,
  isRunchiseReport,
  ParsedRunchiseImport,
  parseRunchiseSalesReport,
} from "./runchiseReport";

const BASE_URL = `${API_URL}/api/sales-imports`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function fetchSalesImports(): Promise<SalesImportSummary[]> {
  const res = await fetch(BASE_URL);
  const data = await handleResponse<{ items: SalesImportSummary[] }>(res);
  return data.items;
}

export async function fetchSalesImportById(id: string): Promise<SalesImportDetail> {
  const res = await fetch(`${BASE_URL}/${id}`);
  return handleResponse(res);
}

export async function createSalesImport(
  parsed: ParsedSalesImport,
  importedBy?: string
): Promise<SalesImportDetail & { stockPosting: StockPosting }> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...parsed, importedBy }),
  });
  return handleResponse(res);
}

/** Saves a Runchise file's products and options together. */
export async function createRunchiseImport(
  parsed: ParsedRunchiseImport
): Promise<{ id: string; stockPosting: StockPosting }> {
  const res = await fetch(`${BASE_URL}/runchise`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sales: parsed.sales, extras: parsed.extras }),
  });
  return handleResponse(res);
}

/** Whether an import came from Runchise — its products and options are
 * deleted together (see the backend's utils/runchiseImport.ts). */
export const isRunchiseImport = (importId: string) => importId.startsWith("runchise-");

/** Deducts stock for every imported row that's linked to a product but
 * not deducted yet — across all periods (older imports included). */
export async function postPendingSales(): Promise<StockPosting> {
  const res = await fetch(`${BASE_URL}/post-pending`, { method: "POST" });
  return handleResponse(res);
}

export async function deleteSalesImport(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete sales import");
  }
}

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 0,
  februari: 1,
  maret: 2,
  april: 3,
  mei: 4,
  juni: 5,
  juli: 6,
  agustus: 7,
  september: 8,
  oktober: 9,
  november: 10,
  desember: 11,
};

function parseIndonesianDate(str: string): Date {
  // Newer Majoo exports append a time, e.g. "01 September 2026, 00:00" — only the date part matters.
  const match = str.trim().match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?)?$/);
  if (!match) throw new Error(`Unrecognized date format: "${str}"`);
  const [, day, monthName, year] = match;
  const month = INDONESIAN_MONTHS[monthName.toLowerCase()];
  if (month === undefined) throw new Error(`Unrecognized Indonesian month name: "${monthName}"`);
  return new Date(Date.UTC(Number(year), month, Number(day)));
}

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** "01 Oktober 2026 - 31 Oktober 2026" → ISO start/end dates. Shared
 * by every Majoo report parser (Penjualan Produk, Sub Ekstra). */
export function parseIndonesianPeriod(value: string): { periodStart: string; periodEnd: string } {
  const [startStr, endStr] = value.split("-").map((s) => s.trim());
  return {
    periodStart: toDateStr(parseIndonesianDate(startStr)),
    periodEnd: toDateStr(parseIndonesianDate(endStr)),
  };
}

/**
 * Parses a Majoo "Laporan Penjualan Produk" (Product Sales Report)
 * .xlsx export into the shape createSalesImport expects. Scans for
 * labeled cells (e.g. "Periode", "Total Penjualan", the "Produk"/"SKU"
 * header row) rather than hardcoding exact row/column numbers, so
 * minor formatting differences between exports don't break this —
 * only the row order and column order within the product table
 * itself are assumed fixed, matching Majoo's own consistent export
 * layout.
 */
export function parseMajooSalesReport(fileName: string, sheetRows: unknown[][]): ParsedSalesImport {
  let periodStart = "";
  let periodEnd = "";
  let totalPenjualan = 0;
  let totalLabaKotor = 0;
  let totalProdukTerjual = 0;
  let headerRowIndex = -1;

  for (let i = 0; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    if (!row) continue;

    if (row[0] === "Periode" && typeof row[1] === "string") {
      ({ periodStart, periodEnd } = parseIndonesianPeriod(row[1]));
    }

    const totalPenjualanIdx = row.findIndex((cell) => cell === "Total Penjualan");
    if (totalPenjualanIdx !== -1) totalPenjualan = Number(row[totalPenjualanIdx + 1]) || 0;

    const totalLabaKotorIdx = row.findIndex((cell) => cell === "Total Laba Kotor");
    if (totalLabaKotorIdx !== -1) totalLabaKotor = Number(row[totalLabaKotorIdx + 1]) || 0;

    const totalProdukIdx = row.findIndex((cell) => cell === "Total Produk Terjual");
    if (totalProdukIdx !== -1) totalProdukTerjual = Number(row[totalProdukIdx + 1]) || 0;

    if (row[0] === "Produk" && row[1] === "SKU") {
      headerRowIndex = i;
    }
  }

  if (headerRowIndex === -1) {
    throw new Error(
      'Could not find the product table (expected a header row starting "Produk", "SKU", ...) — is this a Majoo "Laporan Penjualan Produk" export?'
    );
  }
  if (!periodStart || !periodEnd) {
    throw new Error('Could not find the report\'s "Periode" row to determine which month this covers.');
  }

  // Exactly what the file itself contains — the product link,
  // category and match flags are all resolved server-side on read.
  const rows: ParsedSalesImport["rows"] = [];
  for (let i = headerRowIndex + 1; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    if (!row || row[0] === undefined || row[0] === null || row[0] === "") break; // first blank row ends the table
    rows.push({
      productName: String(row[0]),
      sku: String(row[1] ?? ""),
      outlet: row[2] ? String(row[2]) : null,
      department: row[3] ? String(row[3]) : null,
      category: row[4] ? String(row[4]) : null,
      productType: row[5] ? String(row[5]) : null,
      quantitySold: Number(row[6]) || 0,
      quantitySoldPercent: Number(row[7]) || 0,
      salesRp: Number(row[8]) || 0,
      salesPercent: Number(row[9]) || 0,
      hpp: Number(row[10]) || 0,
      refundQty: Number(row[11]) || 0,
      refundRp: Number(row[12]) || 0,
      hppRefund: Number(row[13]) || 0,
      grossProfitRp: Number(row[14]) || 0,
    });
  }

  if (rows.length === 0) {
    throw new Error("No product rows found below the report's header row.");
  }

  return { periodStart, periodEnd, totalPenjualan, totalLabaKotor, totalProdukTerjual, fileName, rows };
}

export type ParsedSalesFile =
  | { source: "majoo"; sales: ParsedSalesImport }
  | ({ source: "runchise" } & ParsedRunchiseImport);

/** Reads a File (from an <input type="file">) and parses it as a
 * Runchise or Majoo sales report, entirely client-side. */
export async function parseSalesReportFile(file: File): Promise<ParsedSalesFile> {
  const [buffer, XLSX] = await Promise.all([file.arrayBuffer(), import("xlsx")]);
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null });
  if (isRunchiseReport(rows)) {
    const parsed = parseRunchiseSalesReport(file.name, rows);
    assertPeriodFinished(parsed.sales.periodEnd, [
      workbook.Props?.CreatedDate,
      new Date(file.lastModified),
    ]);
    return { source: "runchise", ...parsed };
  }
  return { source: "majoo", sales: parseMajooSalesReport(file.name, rows) };
}

/** Links an unmatched Majoo product name to an existing product by
 * renaming that product to Majoo's name — every row carrying it
 * resolves at once, in every period. */
export async function mapNameToProduct(
  productName: string,
  menuId: string
): Promise<{ message: string }> {
  const res = await fetch(`${API_URL}/api/sales-imports/map-name`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productName, menuId }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to link product");
  }
  return res.json();
}
