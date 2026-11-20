import { API_URL } from "./config";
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

export async function createExtraSalesImport(parsed: ParsedExtraSalesImport): Promise<void> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(parsed),
  });
  await handleResponse(res);
}

/** Deducts stock for every imported Sub Ekstra row that's mapped but
 * not deducted yet — across all periods (older imports included). */
export async function postPendingExtraSales(): Promise<{ posted: number; unmatched: number }> {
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

  const rows: ParsedExtraSalesImport["rows"] = [];
  for (let i = headerRowIndex + 1; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    if (!row || row[0] === undefined || row[0] === null || row[0] === "") break; // first blank row ends the table
    rows.push({
      subExtraName: String(row[0]).trim(),
      extraName: String(row[1] ?? "").trim(),
      quantity: Number(row[2]) || 0,
      quantityPercent: Number(row[3]) || 0,
      salesRp: Number(row[4]) || 0,
      salesPercent: Number(row[5]) || 0,
      grossProfitRp: Number(row[6]) || 0,
      refundQty: Number(row[8]) || 0,
      refundRp: Number(row[9]) || 0,
      hpp: Number(row[10]) || 0,
      hppRefund: Number(row[11]) || 0,
    });
  }

  if (rows.length === 0) {
    throw new Error("No Sub Ekstra rows found below the report's header row.");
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
  return parseMajooSubExtraReport(file.name, rows);
}
