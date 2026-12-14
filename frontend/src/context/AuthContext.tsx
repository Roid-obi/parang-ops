import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AuthUser, UnlockedStaff } from "../types/auth";
import * as authApi from "../api/auth";
import { clearToken, getToken, SESSION_ENDED_EVENT, SessionEndedDetail, setToken } from "../api/authToken";
import { clearResponseCache } from "../api/responseCache";

const ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "scroll"] as const;
/** While someone is actively using the screen, ping the server at most
 * this often so the server-side 15-minute idle limit doesn't end a
 * session that is only being read (reading makes no API calls). */
const HEARTBEAT_MS = 4 * 60 * 1000;
const DEFAULT_IDLE_MINUTES = 15;

type AuthStatus = "loading" | "anonymous" | "authenticated";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** Name/photo of whoever is logged in — see staffOf below. */
  staff: UnlockedStaff | null;
  /** Shown on the login screen, e.g. why the session ended. */
  notice: string | null;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Alias of logout — the sidebar's "Keluar" button. */
  lock: () => void;
  /** Re-reads the account from the server (e.g. after editing your own
   * profile). */
  refreshUser: () => Promise<void>;
  setUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** "Who is acting" for name fields (Purchased by, Prepped by, …): the
 * linked staff profile, or — for an account without one, e.g. an owner
 * created from the CLI — the account itself. Use `user.staff` instead
 * when a real staff profile is required (attendance). */
function staffOf(user: AuthUser | null): UnlockedStaff | null {
  if (!user) return null;
  if (!user.staff) {
    return { id: user.accountId, nickname: user.displayName, fullName: user.displayName, photoUrl: "" };
  }
  const { id, nickname, fullName, photoUrl } = user.staff;
  return { id, nickname, fullName, photoUrl };
}

/**
 * Login state for the whole app. Nothing renders past the login screen
 * (see App.tsx) until the server has confirmed the session. The real
 * checks all happen on the server; this only mirrors them for the UI.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (getToken() ? "loading" : "anonymous"));
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPing = useRef(0);

  const endLocally = useCallback((message: string | null) => {
    clearToken();
    clearResponseCache();
    setUserState(null);
    setStatus("anonymous");
    setNotice(message);
  }, []);

  // Restore the session after a page reload (token in sessionStorage).
  useEffect(() => {
    if (!getToken()) return;
    authApi
      .fetchMe()
      .then((me) => {
        setUserState(me);
        setStatus("authenticated");
        lastPing.current = Date.now();
      })
      .catch((err) => {
        const message = err instanceof authApi.ApiError && err.status === 401 ? err.message : null;
        endLocally(message);
      });
  }, [endLocally]);

  // Any API call answered 401 → back to the login screen with the reason.
  useEffect(() => {
    function onEnded(e: Event) {
      endLocally((e as CustomEvent<SessionEndedDetail>).detail?.message ?? null);
    }
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, [endLocally]);

  const login = useCallback(async (username: string, password: string) => {
    const { token, user: me } = await authApi.login(username, password);
    setToken(token);
    clearResponseCache();
    setUserState(me);
    setStatus("authenticated");
    setNotice(null);
    lastPing.current = Date.now();
    return me;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getToken()) await authApi.logout();
    } catch {
      // Already ended server-side — nothing more to do.
    }
    endLocally(null);
  }, [endLocally]);

  const lock = useCallback(() => {
    void logout();
  }, [logout]);

  const refreshUser = useCallback(async () => {
    const me = await authApi.fetchMe();
    setUserState(me);
  }, []);

  const setUser = useCallback((me: AuthUser) => setUserState(me), []);

  // Idle auto-lock (15 minutes, from the server's own setting) plus a
  // throttled heartbeat while the screen is being used.
  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    const idleMs = (user.session?.idleMinutes ?? DEFAULT_IDLE_MINUTES) * 60 * 1000;

    const onIdle = () => {
      void authApi.logout().catch(() => undefined);
      endLocally("Aplikasi terkunci karena tidak dipakai 15 menit. Silakan masuk lagi.");
    };

    function onActivity() {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(onIdle, idleMs);
      if (Date.now() - lastPing.current > HEARTBEAT_MS) {
        lastPing.current = Date.now();
        authApi.fetchMe().catch(() => undefined);
      }
    }

    onActivity();
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, onActivity));
    };
  }, [status, user, endLocally]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      staff: staffOf(user),
      notice,
      login,
      logout,
      lock,
      refreshUser,
      setUser,
    }),
    [status, user, notice, login, logout, lock, refreshUser, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
