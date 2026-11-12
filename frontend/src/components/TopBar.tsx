import { createPortal } from "react-dom";

interface TopBarProps {
  /** The page's own breadcrumb content — differs per page. */
  breadcrumb: React.ReactNode;

  /**
   * The page's OWN existing search box, passed through unchanged —
   * used by pages whose search state lives in the same component that
   * renders TopBar (Sales Log, Products, Preparation Log). Omit
   * entirely for pages with no search feature (Dashboard, Clean-up
   * Log) — nothing renders, no placeholder.
   */
  search?: React.ReactNode;
  /** Same idea as `search`, for the page's own existing filter button
   * + dropdown panel. */
  filter?: React.ReactNode;

  /**
   * For pages whose search/filter state lives in a CHILD component
   * instead (Category List's two tabs, Stock List/Purchase/Repacked's
   * three tabs, Staff/Attendance's two tabs) — TopBar renders an empty
   * ref'd div here, and the active child tab portals its own existing
   * search JSX into it via `createPortal`. This keeps the search
   * state, fetch calls, and debounce 100% inside the tab component
   * that always owned them; only the DOM location of the already-
   * working JSX moves.
   */
  onSearchSlot?: (el: HTMLDivElement | null) => void;
  /** Same idea as `onSearchSlot`, for a child tab's filter button +
   * panel. Rendered with `position: relative` since every existing
   * FilterPanel-style dropdown positions itself `absolute right-0
   * top-full` against its nearest positioned ancestor. */
  onFilterSlot?: (el: HTMLDivElement | null) => void;
}

export default function TopBar({
  breadcrumb,
  search,
  filter,
  onSearchSlot,
  onFilterSlot,
}: TopBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-2">
      <p className="text-xs tracking-wide text-parang-subtle uppercase font-mono min-w-0 truncate">
        {breadcrumb}
      </p>

      {/* On phones this row drops under the breadcrumb at full width;
          from sm up it sits on the right exactly as before. */}
      <div className="flex w-full items-center gap-3 sm:w-auto sm:shrink-0">
        {search}
        {onSearchSlot && <div ref={onSearchSlot} className="min-w-0 flex-1 sm:w-64 sm:flex-none sm:shrink-0" />}
        {filter}
        {onFilterSlot && <div ref={onFilterSlot} className="relative shrink-0" />}
      </div>
    </div>
  );
}

/** Small helper so tab components don't each need their own `createPortal`
 * import/null-check boilerplate. */
export function TopBarPortal({
  slot,
  children,
}: {
  slot: HTMLDivElement | null;
  children: React.ReactNode;
}) {
  if (!slot) return null;
  return createPortal(children, slot);
}
