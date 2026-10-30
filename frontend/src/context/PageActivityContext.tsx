import { createContext, useContext, useEffect, useRef } from "react";
import { getDataVersion } from "../api/responseCache";

/** How long a hidden page's data is trusted before it's quietly
 * refreshed on return, even if nothing was written on this device —
 * covers changes made from another device. Matches the response
 * cache's TTL. */
const STALE_AFTER_MS = 60_000;

/**
 * App.tsx keeps every page you've visited mounted (just hidden) so
 * coming back to it is instant, with its data, filters and scroll
 * position intact. Each page is wrapped in this provider so code inside
 * it can tell whether it's the one currently on screen.
 */
const PageActivityContext = createContext(true);

export const PageActivityProvider = PageActivityContext.Provider;

export function usePageActive() {
  return useContext(PageActivityContext);
}

/**
 * Call next to a page's own initial-load effect. When the page is shown
 * again after being hidden, re-runs `refresh` in the background — but
 * only if something was saved on this device meanwhile (a purchase on
 * one page changes stock on another) or the data is over a minute old.
 * Otherwise the kept data is shown as-is with no request at all.
 *
 * `refresh` should keep the current data on screen while it runs; the
 * sections only show their "Loading…" state when they have nothing to
 * show yet.
 */
export function useRefreshOnShow(refresh: () => unknown) {
  const active = usePageActive();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const hidden = useRef<{ at: number; version: number } | null>(null);

  useEffect(() => {
    if (!active) {
      hidden.current = { at: Date.now(), version: getDataVersion() };
      return;
    }
    const since = hidden.current;
    hidden.current = null;
    if (
      since &&
      (getDataVersion() !== since.version || Date.now() - since.at > STALE_AFTER_MS)
    ) {
      void refreshRef.current();
    }
  }, [active]);
}
