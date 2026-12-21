import { useCallback, useEffect, useRef, useState } from "react";
import { usePageActive } from "../context/PageActivityContext";

const REFRESH_MS = 60_000;

/** Loads a portal's lists and keeps them current while the page is on
 * screen, since colleagues work from the same ones. */
export function usePortalData<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const active = usePageActive();

  const reload = useCallback(async () => {
    try {
      setData(await fetcherRef.current());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data.");
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void reload();
    const timer = window.setInterval(reload, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [active, reload]);

  return { data, error, reload };
}

const SUB_SCREEN = "portal-sub-screen";

/** A screen inside a portal that the phone's Back button closes. */
export function useSubScreen<T>() {
  const [screen, setScreen] = useState<T | null>(null);
  const isOpen = useRef(false);

  const show = useCallback((next: T | null) => {
    isOpen.current = next !== null;
    setScreen(next);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (isOpen.current) show(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [show]);

  const open = useCallback(
    (next: T) => {
      if (window.history.state !== SUB_SCREEN) {
        window.history.pushState(SUB_SCREEN, "", window.location.pathname);
      }
      show(next);
    },
    [show]
  );

  // After a visit to another menu the entry on top is not ours to go back from.
  const close = useCallback(() => {
    if (window.history.state === SUB_SCREEN) window.history.back();
    else show(null);
  }, [show]);

  return { screen, open, close };
}

/** One save at a time, with its error. `clientKey` stays the same until a
 * save succeeds, so pressing again after a dropped connection cannot record
 * the work twice. */
export function useSubmit() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientKey = useRef<string>(crypto.randomUUID());
  const busy = useRef(false);

  const submit = useCallback(async (work: (clientKey: string) => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await work(clientKey.current);
      clientKey.current = crypto.randomUUID();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan. Silakan coba lagi.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, []);

  return { saving, error, submit };
}
