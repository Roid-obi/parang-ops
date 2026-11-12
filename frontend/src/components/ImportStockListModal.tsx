import { useRef, useState } from "react";
// xlsx (~400 KB) is imported on demand inside each function below, so
// it only downloads when someone actually imports a file.
import { X, UploadCloud, FileSpreadsheet, Loader2, AlertTriangle, Download } from "lucide-react";
import { importStockList, ImportRow, ImportResult } from "../api/stockImport";
import useLockBodyScroll from "./useLockBodyScroll";

/** The sheet the template puts its input grid on. */
const SHEET_NAME = "Stock List";
/** 1-based row holding the column headers in that sheet. */
const HEADER_ROW = 3;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

/** Header text → the field it feeds, exactly as the template spells
 * it. A couple of plain-English aliases are accepted alongside each so
 * a hand-built sheet doesn't have to copy the Indonesian labels
 * verbatim. */
const COLUMNS: Record<keyof Omit<ImportRow, "rowNumber">, string[]> = {
  inventoryType: ["Inventory Type"],
  category: ["Category"],
  itemName: ["Item Name"],
  baseUnitNumber: ["Base Unit (Number)"],
  baseUnit: ["Base Unit (Unit)", "Unit"],
  purchaseUnit: ["Purchase Unit (Unit)"],
  stockPlanned: ["Stock Planned (Number)", "Current Stock"],
  triggerLevel: ["Trigger Level (Number)", "Minimum Stock"],
  triggerLevelUnit: ["Trigger Level (Unit)"],
  pricePerUnit: ["Price Per Unit", "Last Purchase Price"],
};

function cell(row: unknown[], index: number): string {
  if (index < 0) return "";
  const value = row[index];
  return value === null || value === undefined ? "" : String(value).trim();
}

interface ParsedFile {
  rows: ImportRow[];
  /** Rows present in the sheet but entirely blank — skipped silently
   * rather than reported as failures (the template ships ~200 empty
   * rows ready to be filled). */
  blankRows: number;
}

/** Reads the workbook into typed rows. Throws with a readable message
 * if the file doesn't look like the template at all — a wrong sheet or
 * missing headers is a file-level problem, not a row-level one. */
async function parseWorkbook(data: ArrayBuffer): Promise<ParsedFile> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(data, { type: "array" });

  const sheetName = wb.SheetNames.includes(SHEET_NAME)
    ? SHEET_NAME
    : wb.SheetNames.find((n) => n.toLowerCase().includes("stock list"));
  if (!sheetName) {
    throw new Error(
      `This file has no "${SHEET_NAME}" sheet. Use the downloaded template, or rename your sheet to match.`
    );
  }

  const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
    header: 1,
    raw: true,
    blankrows: true,
  });

  const headerRow = (grid[HEADER_ROW - 1] ?? []).map((h) =>
    h === null || h === undefined ? "" : String(h).trim()
  );
  const indexOf = (aliases: string[]) =>
    headerRow.findIndex((h) => aliases.some((a) => a.toLowerCase() === h.toLowerCase()));

  const columnIndex = Object.fromEntries(
    Object.entries(COLUMNS).map(([field, aliases]) => [field, indexOf(aliases)])
  ) as Record<keyof Omit<ImportRow, "rowNumber">, number>;

  const required: (keyof typeof columnIndex)[] = [
    "inventoryType",
    "category",
    "itemName",
    "baseUnit",
    "stockPlanned",
    "triggerLevel",
    "pricePerUnit",
  ];
  const missing = required.filter((f) => columnIndex[f] < 0);
  if (missing.length) {
    throw new Error(
      `Missing column(s) on row ${HEADER_ROW}: ${missing
        .map((f) => COLUMNS[f][0])
        .join(", ")}. Use the downloaded template unchanged.`
    );
  }

  const rows: ImportRow[] = [];
  let blankRows = 0;

  for (let i = HEADER_ROW; i < grid.length; i++) {
    const raw = grid[i] ?? [];
    const itemName = cell(raw, columnIndex.itemName);
    const inventoryType = cell(raw, columnIndex.inventoryType);
    const category = cell(raw, columnIndex.category);

    // A row with none of the three identifying fields is an untouched
    // template row, not a mistake.
    if (!itemName && !inventoryType && !category) {
      blankRows++;
      continue;
    }

    const num = (index: number): number | null => {
      const text = cell(raw, index);
      if (text === "") return null;
      // Tolerates "1.000,50" and "1,000.50" alike — people paste both.
      const normalised = text.replace(/\s/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".");
      const n = Number(normalised);
      return Number.isFinite(n) ? n : NaN;
    };

    rows.push({
      rowNumber: i + 1, // 1-based, matching what Excel shows
      inventoryType,
      category,
      itemName,
      baseUnit: cell(raw, columnIndex.baseUnit),
      baseUnitNumber: num(columnIndex.baseUnitNumber),
      purchaseUnit: cell(raw, columnIndex.purchaseUnit),
      stockPlanned: num(columnIndex.stockPlanned),
      triggerLevel: num(columnIndex.triggerLevel),
      triggerLevelUnit: cell(raw, columnIndex.triggerLevelUnit),
      pricePerUnit: num(columnIndex.pricePerUnit),
    });
  }

  return { rows, blankRows };
}

/** Builds the downloadable Import Error Report. */
async function downloadErrorReport(errors: { rowNumber: number; error: string }[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(
    errors.map((e) => ({ Row: e.rowNumber, Error: e.error }))
  );
  ws["!cols"] = [{ wch: 8 }, { wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Import Errors");
  XLSX.writeFile(wb, `Stock_List_Import_Errors_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

interface ImportStockListModalProps {
  onClose: () => void;
  /** Fires after a run that changed anything, so the page reloads. */
  onImported: () => void;
}

/**
 * "Import Data" for Stock List — reads the
 * "[TEMPLATE] Input Stock List Parang-Ops.xlsx" workbook and posts its
 * rows to /api/ingredients/import, which validates every one of them
 * again and writes each in its own transaction.
 *
 * Parsing happens here rather than server-side so an unusable file is
 * rejected before anything is uploaded; validation happens there
 * because the browser can't be trusted with master data.
 */
export default function ImportStockListModal({
  onClose,
  onImported,
}: ImportStockListModalProps) {
  useLockBodyScroll();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  function selectFile(next: File | null) {
    setError(null);
    setResult(null);
    if (!next) return setFile(null);
    if (!next.name.toLowerCase().endsWith(".xlsx")) {
      setError("Only .xlsx files are supported.");
      return setFile(null);
    }
    if (next.size > MAX_FILE_BYTES) {
      setError(
        `That file is ${(next.size / 1024 / 1024).toFixed(1)} MB — the limit is 5 MB.`
      );
      return setFile(null);
    }
    setFile(next);
  }

  async function handleImport() {
    if (!file) return;
    setImporting(true);
    setError(null);
    setResult(null);
    try {
      // The uploaded file itself is only ever read, never written back.
      const parsed = await parseWorkbook(await file.arrayBuffer());
      if (parsed.rows.length === 0) {
        throw new Error("No filled-in rows found — every data row in the sheet is empty.");
      }
      if (parsed.rows.length > MAX_ROWS) {
        throw new Error(
          `That file has ${parsed.rows.length} rows — the limit is ${MAX_ROWS} per import.`
        );
      }
      const outcome = await importStockList(parsed.rows);
      setResult(outcome);
      if (outcome.imported > 0 || outcome.updated > 0) onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Import Stock List</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              selectFile(e.dataTransfer.files?.[0] ?? null);
            }}
            onClick={() => inputRef.current?.click()}
            className={`rounded-lg border-2 border-dashed px-4 sm:px-6 py-10 text-center cursor-pointer transition-colors ${
              dragging
                ? "border-accent-primary bg-accent-primary/5"
                : "border-parang-outline hover:bg-gray-50"
            }`}
          >
            <UploadCloud className="w-8 h-8 mx-auto text-parang-subtle mb-3" />
            <p className="text-sm font-medium text-parang-text">
              Drag &amp; drop your .xlsx file here
            </p>
            <p className="text-xs text-parang-subtle mt-1">or click to browse — max 5 MB</p>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                selectFile(e.target.files?.[0] ?? null);
                // Lets the same file be picked twice in a row.
                e.target.value = "";
              }}
            />
          </div>

          {file && (
            <div className="flex items-center gap-3 rounded-md border border-parang-divider px-3.5 py-2.5">
              <FileSpreadsheet className="w-4 h-4 text-accent-primary shrink-0" />
              <span className="text-sm text-parang-text truncate flex-1">{file.name}</span>
              <span className="text-xs text-parang-subtle font-mono shrink-0">
                {(file.size / 1024).toFixed(0)} KB
              </span>
              {!importing && (
                <button
                  type="button"
                  onClick={() => selectFile(null)}
                  className="text-parang-subtle hover:text-status-error shrink-0"
                  aria-label="Remove file"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {importing && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-parang-text">
                <Loader2 className="w-4 h-4 animate-spin" />
                Importing — validating and saving each row...
              </div>
              {/* Row-by-row progress isn't reported by the endpoint, so
                  this is an indeterminate bar rather than a fake
                  percentage. */}
              <div className="h-1.5 w-full rounded-full bg-parang-divider overflow-hidden">
                <div className="h-full w-1/3 rounded-full bg-accent-primary animate-[shimmer_1.2s_ease-in-out_infinite]" />
              </div>
            </div>
          )}

          {error && (
            <p className="flex items-start gap-2 text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </p>
          )}

          {result && (
            <div className="rounded-lg border border-parang-outline/40 overflow-hidden">
              <div className="grid grid-cols-3 divide-x divide-parang-divider">
                <Summary label="Imported" value={result.imported} tone="good" />
                <Summary label="Updated" value={result.updated} tone="info" />
                <Summary label="Failed" value={result.failed} tone={result.failed ? "bad" : "muted"} />
              </div>

              {result.errors.length > 0 && (
                <div className="border-t border-parang-divider">
                  <div className="max-h-40 overflow-y-auto">
                    <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                      <thead>
                        <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
                          <th className="px-4 py-2 font-semibold w-16">Row</th>
                          <th className="px-4 py-2 font-semibold">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.errors.map((e, i) => (
                          <tr key={i} className="border-t border-parang-divider">
                            <td className="px-4 py-2 font-mono text-parang-text">{e.rowNumber}</td>
                            <td className="px-4 py-2 text-parang-text">{e.error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadErrorReport(result.errors)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 bg-gray-50 border-t border-parang-divider text-sm font-semibold text-accent-primary hover:bg-gray-100"
                  >
                    <Download className="w-4 h-4" />
                    Download Error Report (.xlsx)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-lg">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
          >
            {result ? "Close" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={!file || importing}
            className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            {importing ? "Importing..." : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Summary({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "good" | "info" | "bad" | "muted";
}) {
  const toneClass = {
    good: "text-status-instock",
    info: "text-accent-primary",
    bad: "text-status-low",
    muted: "text-parang-subtle",
  }[tone];
  return (
    <div className="px-4 py-3 text-center">
      <p className="text-xs uppercase tracking-wide text-parang-subtle mb-1">{label}</p>
      <p className={`text-2xl font-bold font-mono ${toneClass}`}>{value}</p>
    </div>
  );
}
