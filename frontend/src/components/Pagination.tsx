import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageWindow } from "../utils/pageWindow";

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  /** Optional "Showing 1–10 of 96 items" line, shown on the left. */
  summary?: string;
}

/**
 * The app's shared pager, in the same segmented-control language as
 * SegmentedToggle: a soft grey track with the active page lifted out as
 * a white pill. Purely presentational — the caller owns `page` and
 * decides whether that means slicing an array or refetching.
 */
export default function Pagination({ page, totalPages, onChange, summary }: PaginationProps) {
  if (totalPages <= 1) return null;

  const go = (next: number) => onChange(Math.min(totalPages, Math.max(1, next)));

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {summary ? (
        <p className="font-mono text-xs text-parang-subtle">{summary}</p>
      ) : (
        <span />
      )}

      <nav
        className="inline-flex items-center gap-0.5 rounded-full bg-gray-100 p-1"
        aria-label="Pagination"
      >
        <button
          type="button"
          onClick={() => go(page - 1)}
          disabled={page === 1}
          aria-label="Previous page"
          className="flex h-7 w-7 items-center justify-center rounded-full text-parang-subtle transition-colors hover:text-parang-text disabled:opacity-30 disabled:hover:text-parang-subtle"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {pageWindow(page, totalPages).map((p, i) =>
          p === null ? (
            <span
              key={`gap-${i}`}
              aria-hidden="true"
              className="px-1 text-xs text-parang-subtle"
            >
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => go(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? "page" : undefined}
              className={`h-7 min-w-[1.75rem] rounded-full px-2 font-mono text-xs font-medium transition-colors ${
                p === page
                  ? "bg-white text-parang-text shadow-sm"
                  : "text-parang-subtle hover:text-parang-text"
              }`}
            >
              {p}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => go(page + 1)}
          disabled={page === totalPages}
          aria-label="Next page"
          className="flex h-7 w-7 items-center justify-center rounded-full text-parang-subtle transition-colors hover:text-parang-text disabled:opacity-30 disabled:hover:text-parang-subtle"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}
