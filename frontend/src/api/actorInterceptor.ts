import { UnlockedStaff } from "../types/auth";

const SESSION_STORAGE_KEY = "parang-unlocked-staff";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Every mutating endpoint that logs to ActivityLog (see
 * backend/src/middleware/actor.ts) needs to know who's making the
 * request. Rather than adding an actor field to every one of this
 * app's 22+ `api/*.ts` files and every call site that uses them, this
 * wraps the global `fetch` ONCE — imported for its side effect from
 * main.tsx, before React ever renders — and attaches the currently
 * unlocked staff (same sessionStorage key AuthContext.tsx already
 * reads/writes) as `X-Actor-Name`/`X-Actor-Id` headers on every
 * mutating request. Every existing and future `fetch()` call in the
 * app benefits automatically.
 */
export function installActorHeaderInterceptor() {
  const nativeFetch = window.fetch.bind(window);

  window.fetch = ((input: RequestInfo | URL, init: RequestInit = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    if (!MUTATING_METHODS.has(method)) {
      return nativeFetch(input, init);
    }

    let staff: UnlockedStaff | null = null;
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      staff = raw ? JSON.parse(raw) : null;
    } catch {
      staff = null;
    }

    if (!staff?.fullName) {
      return nativeFetch(input, init);
    }

    const headers = new Headers(init.headers);
    headers.set("X-Actor-Name", staff.fullName);
    if (staff.id) headers.set("X-Actor-Id", staff.id);

    return nativeFetch(input, { ...init, headers });
  }) as typeof window.fetch;
}
