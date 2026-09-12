import { API_URL } from "./config";
/** One parsed row from the Stock List template, as sent to the import
 * endpoint. Numeric fields are `null` when the cell was blank and
 * `NaN` when it held something non-numeric — the server reports both
 * as a row-level error rather than silently coercing them to 0. */
export interface ImportRow {
  /** 1-based row number as shown in Excel, echoed back in errors. */
  rowNumber: number;
  inventoryType: string;
  category: string;
  itemName: string;
  baseUnit: string;
  baseUnitNumber: number | null;
  purchaseUnit: string;
  stockPlanned: number | null;
  triggerLevel: number | null;
  triggerLevelUnit: string;
  pricePerUnit: number | null;
}

export interface ImportResult {
  imported: number;
  updated: number;
  failed: number;
  errors: { rowNumber: number; error: string }[];
}

export async function importStockList(rows: ImportRow[]): Promise<ImportResult> {
  const res = await fetch(`${API_URL}/api/ingredients/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // NaN isn't valid JSON — sent as null so the server's own "must be
    // a number" check reports it as a row error.
    body: JSON.stringify({ rows }, (_key, value) =>
      typeof value === "number" && Number.isNaN(value) ? null : value
    ),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Import failed with status ${res.status}`);
  }
  return res.json();
}
