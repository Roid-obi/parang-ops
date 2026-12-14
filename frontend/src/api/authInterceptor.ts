import { API_URL } from "./config";
import { clearToken, getToken, notifySessionEnded } from "./authToken";

/**
 * Wraps the global `fetch` ONCE (from main.tsx, before React renders) so
 * every existing and future `api/*.ts` call sends the login token
 * without each file having to remember it:
 *
 * - Adds `Authorization: Bearer <token>` to every request for this
 *   app's own API (`${API_URL}/api/...`) — never to other sites.
 * - When the API answers 401 (session ended: logout elsewhere, idle 15
 *   minutes, 12 hours passed, access revoked), clears the token and
 *   tells AuthContext, which returns to the login screen.
 *
 * A token in a header (rather than a cookie) works even though the
 * frontend and backend are on different domains — Safari on iPad blocks
 * cross-site cookies by default.
 */

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function isOwnApi(url: string): boolean {
  const apiRoot = `${API_URL}/api/`;
  if (API_URL) return url.startsWith(apiRoot);
  // Same-origin deployment (API_URL empty): relative "/api/..." paths.
  return url.startsWith("/api/") || url.startsWith(`${window.location.origin}/api/`);
}

const LOGIN_PATH = "/api/auth/login";

export function installAuthInterceptor() {
  const nativeFetch = window.fetch.bind(window);

  window.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = requestUrl(input);
    if (!isOwnApi(url)) return nativeFetch(input, init);

    const token = getToken();
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);

    const response = await nativeFetch(input, { ...init, headers });

    if (response.status === 401 && !url.includes(LOGIN_PATH) && token) {
      const body = await response
        .clone()
        .json()
        .catch(() => ({}) as { message?: string });
      clearToken();
      notifySessionEnded(body?.message ?? "Sesi sudah berakhir. Silakan masuk lagi.");
    }
    return response;
  }) as typeof window.fetch;
}
