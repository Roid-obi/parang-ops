/**
 * Every page in App.tsx unmounts when you navigate away and re-fetches
 * everything when you come back — against a remote database that's a
 * spinner on every single tab switch. Like actorInterceptor.ts, this
 * wraps the global `fetch` ONCE (from main.tsx) so every `api/*.ts`
 * call benefits without touching any of them:
 *
 * - GET /api/* responses are kept in memory for CACHE_TTL_MS, so
 *   revisiting a page (or two components asking for the same list,
 *   e.g. dropdown data) is answered instantly from the first response.
 * - Identical GETs already in flight share one network request.
 * - ANY mutating request (POST/PUT/PATCH/DELETE) clears the whole cache,
 *   both when it's sent and when it lands — this app's writes ripple
 *   across many endpoints (a purchase moves stock, dashboard, ledger…),
 *   so per-endpoint invalidation would be fragile. Pages already reload
 *   after their own saves, and that reload now goes to the network.
 *
 * Changes made from ANOTHER device show up once the TTL lapses or after
 * any write on this one. Pass `cache: "no-store"` to force a fresh GET.
 */

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  storedAt: number;
  response: Promise<Response>;
}

const cache = new Map<string, CacheEntry>();
/** Bumped on every write, so a GET that was already in flight when the
 * write happened can't store its (possibly pre-write) rows afterwards. */
let generation = 0;

export function clearResponseCache() {
  generation++;
  cache.clear();
}

/** Changes whenever this device writes anything — lets a kept-alive
 * page tell, on being shown again, whether its data may be out of date
 * (see useRefreshOnShow). */
export function getDataVersion() {
  return generation;
}

/* Count of /api requests actually on the network (cache hits excluded),
 * for NetworkActivityBar — the one app-wide sign that a silent
 * background refresh is in progress. */
let inFlight = 0;
const inFlightListeners = new Set<(count: number) => void>();

export function subscribeInFlight(listener: (count: number) => void) {
  inFlightListeners.add(listener);
  listener(inFlight);
  return () => {
    inFlightListeners.delete(listener);
  };
}

function track(request: Promise<Response>) {
  inFlight++;
  inFlightListeners.forEach((l) => l(inFlight));
  const done = () => {
    inFlight--;
    inFlightListeners.forEach((l) => l(inFlight));
  };
  request.then(done, done);
  return request;
}

function abortError() {
  return new DOMException("The operation was aborted.", "AbortError");
}

/** The shared request deliberately ignores any one caller's signal —
 * aborting it would fail every other caller waiting on it — so each
 * caller's own signal only abandons its own wait. The request still
 * finishes and lands in the cache for whoever asks next. */
function withCallerSignal(response: Promise<Response>, signal?: AbortSignal | null) {
  if (!signal) return response;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<Response>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    response.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export function installResponseCache() {
  const innerFetch = window.fetch;

  window.fetch = ((input: RequestInfo | URL, init: RequestInit = {}) => {
    // Request objects carry their own method/body/signal; nothing in
    // this app builds them, so they simply pass straight through.
    if (input instanceof Request) return innerFetch(input, init);

    const method = (init.method ?? "GET").toUpperCase();
    if (method !== "GET") {
      clearResponseCache();
      return track(innerFetch(input, init)).finally(clearResponseCache);
    }

    const key = input instanceof URL ? input.href : input;
    if (!key.includes("/api/")) return innerFetch(input, init);
    if (init.cache === "no-store" || init.cache === "reload") {
      return track(innerFetch(input, init));
    }

    const cached = cache.get(key);
    if (cached && Date.now() - cached.storedAt < CACHE_TTL_MS) {
      return withCallerSignal(cached.response.then((res) => res.clone()), init.signal);
    }

    const { signal, ...sharedInit } = init;
    const startedAt = generation;
    const response = track(innerFetch(input, sharedInit)).then((res) => {
      // Errors are never cached — a retry should really retry.
      if ((!res.ok || startedAt !== generation) && cache.get(key)?.response === response) {
        cache.delete(key);
      }
      return res;
    });
    response.catch(() => {
      if (cache.get(key)?.response === response) cache.delete(key);
    });
    cache.set(key, { storedAt: Date.now(), response });

    return withCallerSignal(response.then((res) => res.clone()), signal);
  }) as typeof window.fetch;
}
