import { API_URL } from "./config";
import { StockPosting } from "../utils/stockPosting";
import { isRunchiseReport } from "./runchiseReport";
import { parseIndonesianPeriod } from "./salesImports";
import {
  ExtraSalesImportDetail,
  ExtraSalesImportSummary,
  ParsedExtraSalesImport,
} from "../types/extraSales";

const BASE_URL = `${API_URL}/api/extra-sales`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function fetchExtraSalesImports(): Promise<ExtraSalesImportSummary[]> {
  const res = await fetch(BASE_URL);
  const data = await handleResponse<{ items: ExtraSalesImportSummary[] }>(res);
  return data.items;
}

export async function fetchExtraSalesImportById(id: string): Promise<ExtraSalesImportDetail> {
  const res = await fetch(`${BASE_URL}/${id}`);
  return handleResponse(res);
}

export async function createExtraSalesImport(
  parsed: ParsedExtraSalesImport
): Promise<{ stockPosting: StockPosting }> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(parsed),
  });
  return handleResponse(res);
}

/** Deducts stock for every imported Sub Ekstra row that's mapped but
 * not deducted yet — across all periods (older imports included). */
export async function postPendingExtraSales(): Promise<StockPosting> {
  const res = await fetch(`${BASE_URL}/post-pending`, { method: "POST" });
  return handleResponse(res);
}

export async function deleteExtraSalesImport(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  await handleResponse(res);
}

/** Links a Sub Ekstra option to the Product whose recipe is one serving
 * of it — applies to every imported period at once. */
export async function mapExtraOption(
  extraName: string,
  subExtraName: string,
  menuId: string
): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/map`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ extraName, subExtraName, menuId }),
  });
  return handleResponse(res);
}

export async function unmapExtraOption(extraName: string, subExtraName: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/map`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ extraName, subExtraName }),
  });
  await handleResponse(res);
}

/**
 * Parses a Majoo "Laporan Penjualan Sub Ekstra (Rangkuman)" .xlsx into
 * the shape createExtraSalesImport expects. Like parseMajooSalesReport,
 * it scans for labeled cells ("Periode", "Total Penjualan", the
 * "Sub Ekstra"/"Ekstra" header row) instead of fixed row numbers; only
 * the column order inside the table is assumed, matching Majoo's export:
 * Sub Ekstra, Ekstra, Jumlah, Jumlah (%), Penjualan, Penjualan (%),
 * Laba Kotor, Laba Kotor (%), Jumlah Refund, Refund, HPP, HPP Refund.
 *
 * The plain "Laporan Penjualan Ekstra" (groups only, no options) is
 * rejected with a pointer to the right export.
 */
export function parseMajooSubExtraReport(fileName: string, sheetRows: unknown[][]): ParsedExtraSalesImport {
  let period: { periodStart: string; periodEnd: string } | null = null;
  let totalPenjualan = 0;
  let totalSubExtra = 0;
  let totalRefund = 0;
  let headerRowIndex = -1;
  let sawGroupOnlyHeader = false;

  for (let i = 0; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    if (!row) continue;

    if (row[0] === "Periode" && typeof row[1] === "string") {
      period = parseIndonesianPeriod(row[1]);
    }

    const labelValue = (label: string) => {
      const idx = row.findIndex((cell) => cell === label);
      return idx === -1 ? null : Number(row[idx + 1]) || 0;
    };
    totalPenjualan = labelValue("Total Penjualan") ?? totalPenjualan;
    totalSubExtra = labelValue("Total Sub Ekstra") ?? totalSubExtra;
    totalRefund = labelValue("Total Refund Sub Ekstra") ?? totalRefund;

    if (row[0] === "Sub Ekstra" && row[1] === "Ekstra") headerRowIndex = i;
    if (row[0] === "Ekstra" && row[1] === "Jumlah") sawGroupOnlyHeader = true;
  }

  if (headerRowIndex === -1) {
    throw new Error(
      sawGroupOnlyHeader
        ? 'This is "Laporan Penjualan Ekstra" (groups only). Export "Laporan Penjualan Sub Ekstra (Rangkuman)" from Majoo instead — it lists each option (Ice, Hot, Seasonal, ...).'
        : 'Could not find the Sub Ekstra table (expected a header row starting "Sub Ekstra", "Ekstra", ...) — is this a Majoo "Laporan Penjualan Sub Ekstra" export?'
    );
  }
  if (!period) {
    throw new Error('Could not find the report\'s "Periode" row to determine which period this covers.');
  }

  // Columns are located by their header text, not position: the
  // "Rangkuman" export and the per-"Outlet" export carry the same
  // columns, but the Outlet one inserts an extra column after "Ekstra",
  // which shifted every figure one place when read by index (Jumlah
  // landed in Jumlah (%), etc.). Falls back to the Rangkuman positions
  // for any header that isn't found.
  const header = sheetRows[headerRowIndex].map((cell) =>
    String(cell ?? "")
      .toLowerCase()
      .replace(/\(rp\.?\)/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
  const col = (label: string, fallback: number) => {
    const idx = header.indexOf(label);
    return idx === -1 ? fallback : idx;
  };
  const C = {
    subExtra: col("sub ekstra", 0),
    extra: col("ekstra", 1),
    quantity: col("jumlah", 2),
    quantityPercent: col("jumlah (%)", 3),
    salesRp: col("penjualan", 4),
    salesPercent: col("penjualan (%)", 5),
    grossProfitRp: col("laba kotor", 6),
    refundQty: col("jumlah refund", 8),
    refundRp: col("refund", 9),
    hpp: col("hpp", 10),
    hppRefund: col("hpp refund", 11),
  };

  const rows: ParsedExtraSalesImport["rows"] = [];
  for (let i = headerRowIndex + 1; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    if (!row || row[0] === undefined || row[0] === null || row[0] === "") break; // first blank row ends the table
    rows.push({
      subExtraName: String(row[C.subExtra]).trim(),
      extraName: String(row[C.extra] ?? "").trim(),
      quantity: Number(row[C.quantity]) || 0,
      quantityPercent: Number(row[C.quantityPercent]) || 0,
      salesRp: Number(row[C.salesRp]) || 0,
      salesPercent: Number(row[C.salesPercent]) || 0,
      grossProfitRp: Number(row[C.grossProfitRp]) || 0,
      refundQty: Number(row[C.refundQty]) || 0,
      refundRp: Number(row[C.refundRp]) || 0,
      hpp: Number(row[C.hpp]) || 0,
      hppRefund: Number(row[C.hppRefund]) || 0,
    });
  }

  if (rows.length === 0) {
    throw new Error("No Sub Ekstra rows found below the report's header row.");
  }

  // Cross-check against Majoo's own header figure. If the columns were
  // misread (a different export layout, a renamed header), the row
  // quantities won't add up to "Total Sub Ekstra" — refuse the file
  // rather than save wrong quantities that would then deduct wrong stock.
  const quantitySum = rows.reduce((sum, r) => sum + r.quantity, 0);
  if (totalSubExtra > 0 && quantitySum !== totalSubExtra) {
    throw new Error(
      `The quantities in this file add up to ${quantitySum}, but its header says "Total Sub Ekstra" is ${totalSubExtra}, so the columns weren't read correctly. Nothing was imported. Export "Laporan Penjualan Sub Ekstra (Rangkuman)" from Majoo and try again, or send this file to the developer.`
    );
  }

  return { ...period, totalPenjualan, totalSubExtra, totalRefund, fileName, rows };
}

/** Reads a File (from an <input type="file">) and parses it as a Majoo
 * Sub Ekstra report, entirely client-side. */
export async function parseSubExtraReportFile(file: File): Promise<ParsedExtraSalesImport> {
  const [buffer, XLSX] = await Promise.all([file.arrayBuffer(), import("xlsx")]);
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null });
  if (isRunchiseReport(rows)) {
    throw new Error("This is a Runchise file. Import it in Sales Log: its options show up here automatically.");
  }
  return parseMajooSubExtraReport(file.name, rows);
}
