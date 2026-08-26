import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { UnlockedStaff } from "../types/auth";

const SESSION_STORAGE_KEY = "parang-unlocked-staff";
// 5 minutes of no mouse/keyboard/touch activity re-locks the app — a
// reasonable idle window for a shared device sitting at a bar counter
// that anyone could walk up to. Not user-configurable yet; a real
// deployment might want this as a per-outlet setting.
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "scroll"] as const;

interface AuthContextValue {
  staff: UnlockedStaff | null;
  unlock: (staff: UnlockedStaff) => void;
  lock: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Session-scoped (not localStorage — a security gate shouldn't
 * silently stay unlocked forever just because the browser was never
 * fully closed) unlocked-staff state, plus the idle-timeout auto-lock
 * PinGate's own spec calls for. Wraps the whole app in App.tsx, above
 * everything else, so nothing renders without passing through
 * PinGate first.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [staff, setStaff] = useState<UnlockedStaff | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lock = useCallback(() => {
    setStaff(null);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Private browsing / storage disabled — locking still works via
      // the in-memory state above, just won't survive a reload.
    }
  }, []);

  const unlock = useCallback((newStaff: UnlockedStaff) => {
    setStaff(newStaff);
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newStaff));
    } catch {
      // Same as above — unlock still works for this session.
    }
  }, []);

  // Idle-timeout auto-lock — only actively listens while unlocked;
  // no point tracking activity against a PIN screen that's already
  // locked.
  useEffect(() => {
    if (!staff) return;

    function resetTimer() {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(lock, IDLE_TIMEOUT_MS);
    }

    resetTimer();
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, resetTimer));

    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, resetTimer));
    };
  }, [staff, lock]);

  return <AuthContext.Provider value={{ staff, unlock, lock }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
