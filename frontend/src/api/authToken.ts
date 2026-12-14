/**
 * The login session token, held in sessionStorage: it survives a page
 * reload but not closing the tab/browser, so a shared bar tablet that
 * gets closed doesn't stay logged in. The token itself is meaningless
 * without the server's session row — logout, the 15-minute idle limit,
 * the 12-hour limit and the owner revoking access all end it there.
 */
const TOKEN_KEY = "parang-session-token";
/** Fired when the API answers 401: the session ended server-side. */
export const SESSION_ENDED_EVENT = "parang:session-ended";

let memoryToken: string | null = null;

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? memoryToken;
  } catch {
    return memoryToken;
  }
}

export function setToken(token: string) {
  memoryToken = token;
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Private browsing / storage disabled — the in-memory copy still works.
  }
}

export function clearToken() {
  memoryToken = null;
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export interface SessionEndedDetail {
  message: string;
}

export function notifySessionEnded(message: string) {
  window.dispatchEvent(new CustomEvent<SessionEndedDetail>(SESSION_ENDED_EVENT, { detail: { message } }));
}
