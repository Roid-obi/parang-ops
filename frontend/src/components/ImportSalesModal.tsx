import { useRef, useState } from "react";
import { X, Upload, FileSpreadsheet } from "lucide-react";
import {
  createRunchiseImport,
  createSalesImport,
  ParsedSalesFile,
  parseSalesReportFile,
} from "../api/salesImports";
import { stockPostingNotice } from "../utils/stockPosting";

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function formatDateRange(start: string, end: string) {
  const fmt = (d: string) =>
    new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  return `${fmt(start)} – ${fmt(end)}`;
}

interface ImportSalesModalProps {
  onClose: () => void;
  onImported: () => void;
}

/**
 * Imports a Runchise "Daftar Penjualan" export (products and options in
 * one file) or a Majoo "Laporan Penjualan Produk" one — parsed
 * entirely client-side (see api/salesImports.ts's
 * parseSalesReportFile), then shown as a preview before actually
 * submitting, since a bad/wrong-file parse should be obvious before
 * it's committed. The backend does the one thing that actually needs
 * a database round-trip: rejecting the import if its period overlaps
 * one already on file.
 */
export default function ImportSalesModal({ onClose, onImported }: ImportSalesModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ParsedSalesFile | null>(null);
  const parsed = file?.sales ?? null;
  const runchise = file?.source === "runchise" ? file : null;
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Set once the import is saved but needs attention. */
  const [notice, setNotice] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;

    setNotice(null);
    setParseError(null);
    setSubmitError(null);
    setFile(null);
    try {
      setFile(await parseSalesReportFile(picked));
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Failed to read this file — make sure it's a valid .xlsx."
      );
    }
  }

  async function handleConfirm() {
    if (!file) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { stockPosting } =
        file.source === "runchise"
          ? await createRunchiseImport(file)
          : await createSalesImport(file.sales);
      onImported();
      const message = stockPostingNotice(stockPosting);
      if (message) setNotice(message);
      else onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to import this file.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">Import Sales Data</h2>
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
          <p className="text-sm text-parang-subtle">
            Upload Runchise's "Daftar Penjualan" export, grouped "Per Item", once the day is over.
            Majoo's "Laporan Penjualan Produk" also works. Overlapping periods are rejected to avoid
            double-counting.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFile}
            className="hidden"
          />

          {!parsed ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-2 border-2 border-dashed border-parang-outline rounded-lg py-10 text-parang-subtle hover:bg-gray-50 hover:text-parang-text"
            >
              <Upload className="w-6 h-6" />
              <span className="text-sm font-medium">Click to choose a .xlsx file</span>
            </button>
          ) : (
            <div className="border border-parang-divider rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-accent-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-parang-text truncate">
                    {parsed.fileName}
                  </p>
                  <p className="text-xs text-parang-subtle">
                    {formatDateRange(parsed.periodStart, parsed.periodEnd)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setSubmitError(null);
                  }}
                  className="ml-auto text-xs font-medium text-parang-subtle hover:text-parang-text shrink-0"
                >
                  Change file
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-gray-50 rounded-md p-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-0.5">
                    Total Sales
                  </p>
                  <p className="text-sm font-bold text-parang-text">
                    {formatRupiah(parsed.totalPenjualan)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-0.5">
                    {runchise ? "Cancelled" : "Gross Profit"}
                  </p>
                  <p className="text-sm font-bold text-parang-text">
                    {runchise
                      ? runchise.cancelledQty.toLocaleString("id-ID")
                      : formatRupiah(parsed.totalLabaKotor)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-0.5">
                    Units Sold
                  </p>
                  <p className="text-sm font-bold text-parang-text">
                    {parsed.totalProdukTerjual.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>

              <p className="text-xs text-parang-subtle">
                {parsed.rows.length} product{parsed.rows.length === 1 ? "" : "s"} found in this
                report.
              </p>
              {runchise?.extras && (
                <p className="text-xs text-parang-subtle">
                  Options: {runchise.extras.rows.map((r) => `${r.subExtraName} ${r.quantity}`).join(", ")}
                </p>
              )}
              {runchise && runchise.linesToCheck.length > 0 && (
                <div className="rounded-md bg-accent-warningBg/50 px-3 py-2 text-xs text-parang-text">
                  <p className="font-semibold">Check the option counts before importing:</p>
                  <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-4">
                    {runchise.linesToCheck.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {parseError && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {parseError}
            </p>
          )}
          {notice && (
            <p className="text-sm text-parang-text bg-accent-warningBg rounded-md px-3 py-2">
              {notice}
            </p>
          )}
          {submitError && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {submitError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-white"
          >
            {notice ? "Tutup" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!parsed || submitting || notice !== null}
            className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            {submitting ? "Importing..." : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
