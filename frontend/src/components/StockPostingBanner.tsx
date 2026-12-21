import { useState } from "react";
import { PackageCheck, PackageMinus } from "lucide-react";
import { StockPosting, stockPostingNotice } from "../utils/stockPosting";

interface StockPostingBannerProps {
  /** Rows with a quantity above 0 — the ones that can deduct stock. */
  totalRows: number;
  /** Rows already posted (their stock is deducted). */
  postedRows: number;
  /** Not posted yet but linked to a product — postable right now. */
  readyRows: number;
  /** Not posted because they aren't linked to a product yet. */
  unlinkedRows: number;
  /** What "linking" is called on this page, for the hint text. */
  linkHint: string;
  /** Posts every pending row across ALL imports (the endpoint is
   * global, which is also how imports from before stock posting existed
   * get deducted). Resolves once the page has reloaded. */
  onPostPending: () => Promise<StockPosting>;
}

/**
 * Tells the user whether an imported period has actually taken its
 * ingredients out of stock, and offers to finish the job for rows that
 * can be posted now. Stock deduction happens automatically on import;
 * this only matters for older imports and rows linked afterward.
 */
export default function StockPostingBanner({
  totalRows,
  postedRows,
  readyRows,
  unlinkedRows,
  linkHint,
  onPostPending,
}: StockPostingBannerProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (totalRows === 0) return null;
  const complete = postedRows >= totalRows;

  async function handlePost() {
    setBusy(true);
    setError(null);
    try {
      setError(stockPostingNotice(await onPostPending()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deduct stock.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        complete
          ? "border-status-instockBg bg-status-instockBg/40 text-status-instock"
          : "border-accent-warningBg bg-accent-warningBg/50 text-parang-text"
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {complete ? (
          <PackageCheck className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <PackageMinus className="mt-0.5 h-4 w-4 shrink-0 text-accent-warning" />
        )}
        <div className="min-w-0">
          <p className="font-semibold">
            {complete
              ? "Stock deducted for every row in this period."
              : `Stock deducted for ${postedRows} of ${totalRows} rows.`}
          </p>
          {!complete && (
            <p className="mt-0.5 text-xs text-parang-subtle">
              {readyRows > 0 && `${readyRows} row${readyRows === 1 ? "" : "s"} can be deducted now. `}
              {unlinkedRows > 0 &&
                `${unlinkedRows} row${unlinkedRows === 1 ? " isn't" : "s aren't"} ${linkHint} yet — they deduct stock as soon as they are.`}
            </p>
          )}
          {error && <p className="mt-1 text-xs font-medium text-status-low">{error}</p>}
        </div>
      </div>
      {readyRows > 0 && (
        <button
          type="button"
          onClick={handlePost}
          disabled={busy}
          className="shrink-0 rounded-md bg-accent-primary px-3.5 py-2 text-sm font-medium text-white hover:bg-accent-primaryDeep disabled:opacity-60"
        >
          {busy ? "Deducting…" : "Deduct stock now"}
        </button>
      )}
    </div>
  );
}
