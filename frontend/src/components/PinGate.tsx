import { useEffect, useRef, useState } from "react";
import { BREAKPOINTS, useMediaQuery } from "../hooks/useMediaQuery";
import { verifyPin, checkAuthStatus } from "../api/auth";
import { UnlockedStaff } from "../types/auth";

const PIN_LENGTH = 4;

/** Brand short name in the greeting — this screen runs BEFORE anyone
 * is identified, so it can't greet a person by name. */
const BRAND_SHORT_NAME = "Par";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 18) return "Good Afternoon";
  return "Good Evening";
}

/** Every size on this screen is expressed in design pixels measured off
 * the 5760×3240 reference comp (÷3 → a 1920×1080 frame). `--u` is one
 * of those design pixels: it shrinks on shorter/narrower desktops so
 * the whole composition keeps the reference's proportions and still
 * fits 100vh without scrolling, and grows past 1920 on larger screens.
 * `u(n)` turns a reference measurement straight into a CSS length. */
const u = (n: number) => `calc(var(--u) * ${n})`;

/** The white card's left edge sits at 59.06% of the viewport in the
 * reference comp. The artwork behind it is a full-viewport cover — in
 * the comp its left 59.06% is what shows, pixel for pixel, and the card
 * simply overlaps the rest. */
const CARD_LEFT = "59.06%";

const INK = "#1D1202"; // dark brown — title, body, PIN borders

interface PinGateProps {
  onUnlock: (staff: UnlockedStaff) => void;
}

/**
 * The app-wide security gate — nothing else renders until this
 * resolves (see App.tsx).
 *
 * Reuses the SAME 4-digit PIN every staff member already has from Add
 * Staff rather than a separate app-login PIN: type digits, the server
 * matches them against every staff member's own PIN and reports back
 * who that was, no identity-picking step. When the team list is
 * completely empty a universal PIN (0000) is accepted instead — see
 * authController's verifyPin — so there's still a way in to add the
 * first staff member.
 *
 * Layout is the split cover from the design comp: full-bleed artwork on
 * the left with the brand headline, a rounded white card on the right
 * holding the PIN entry. There is no submit button — the fourth digit
 * submits.
 */
export default function PinGate({ onUnlock }: PinGateProps) {
  const [digits, setDigits] = useState<string[]>(Array(PIN_LENGTH).fill(""));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [showUniversalHint, setShowUniversalHint] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  // Phones get a single-panel layout: the PIN card fills the screen and
  // `--u` is scaled off a ~720-design-px-wide column instead of the
  // 1920×1080 frame, which would shrink everything to ~20%.
  const compact = !useMediaQuery(BREAKPOINTS.md);

  /* Park the caret on the first empty box — on mount, and again once a
   * failed attempt finishes. It has to wait for `submitting` to clear:
   * the boxes are disabled while the request is in flight, and calling
   * focus() on a disabled input does nothing. */
  useEffect(() => {
    if (submitting) return;
    const next = digits.indexOf("");
    if (next >= 0) inputRefs.current[next]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitting]);

  useEffect(() => {
    checkAuthStatus()
      .then((status) => setShowUniversalHint(!status.hasAnyStaff))
      .catch((err) => console.error("Failed to check auth status:", err));
  }, []);

  async function submit(pin: string) {
    setSubmitting(true);
    setError(null);
    try {
      const staff = await verifyPin(pin);
      onUnlock(staff);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Incorrect PIN.");
      setShake(true);
      setDigits(Array(PIN_LENGTH).fill(""));
      setTimeout(() => setShake(false), 400);
    } finally {
      setSubmitting(false);
    }
  }

  function handleDigitChange(index: number, rawValue: string) {
    const value = rawValue.replace(/\D/g, "").slice(-1); // keep only the last digit typed
    setError(null);
    const next = [...digits];
    next[index] = value;
    setDigits(next);

    if (value && index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    if (next.every((d) => d !== "")) {
      submit(next.join(""));
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, PIN_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(PIN_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setDigits(next);
    if (pasted.length === PIN_LENGTH) {
      submit(pasted);
    } else {
      inputRefs.current[pasted.length]?.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] overflow-hidden bg-white animate-fade-in"
      style={{
        ["--u" as string]: compact
          ? "min(100vw / 720, 100dvh / 1080)"
          : "min(100vw / 1920, 100vh / 1080)",
        fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      }}
    >
      {/* LEFT — artwork runs under the card so the card overlaps it. */}
      <img
        src="/login-background.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full select-none object-cover object-left"
      />

      <img
        src="/parang-logo.png"
        alt="Parang"
        className="absolute select-none"
        style={{ top: u(65), left: u(65), width: u(95) }}
      />

      <div
        className="absolute text-white"
        style={{ left: u(65), bottom: u(61.5), maxWidth: u(760) }}
      >
        <h2
          className="font-extrabold italic"
          style={{ fontSize: u(86), lineHeight: u(95), letterSpacing: "-0.015em" }}
        >
          Manage Smarter.
          <br />
          Work Faster.
        </h2>
        <p
          className="font-semibold italic"
          style={{ fontSize: u(32), lineHeight: u(41), marginTop: u(22), maxWidth: u(760) }}
        >
          Stay organized, stay efficient, and keep every operation under control.
        </p>
      </div>

      {/* RIGHT — the PIN card. Rounded on its left side only. */}
      <div
        className="absolute inset-y-0 right-0 bg-white"
        style={{
          left: compact ? 0 : CARD_LEFT,
          borderTopLeftRadius: compact ? 0 : u(50),
          borderBottomLeftRadius: compact ? 0 : u(50),
          boxShadow: compact ? "none" : "0 0 80px rgba(29, 18, 2, 0.14)",
        }}
      >
        <div
          className="flex h-full flex-col items-center text-center"
          style={{ paddingTop: u(270.7), color: INK, paddingInline: compact ? "1rem" : undefined }}
        >
          <h1 className="font-bold" style={{ fontSize: u(63), lineHeight: 1 }}>
            {greeting()}, <span className="italic">{BRAND_SHORT_NAME}</span>!
          </h1>

          <p className="font-medium" style={{ fontSize: u(23.5), marginTop: u(30) }}>
            Enter your 4-digit PIN to access your workspace.
          </p>

          <div
            className={`flex ${shake ? "animate-[shake_0.4s]" : ""}`}
            style={{ gap: u(24), marginTop: u(21) }}
          >
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => (inputRefs.current[i] = el)}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={1}
                value={d}
                disabled={submitting}
                onChange={(e) => handleDigitChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                aria-label={`PIN digit ${i + 1}`}
                aria-invalid={!!error}
                className="bg-white text-center font-bold outline-none ring-0 ring-[#1D1202]/15 transition-[box-shadow] duration-150 focus:ring-4 disabled:opacity-60"
                style={{
                  width: u(90),
                  height: u(120),
                  fontSize: u(32),
                  borderRadius: u(12),
                  border: `${u(2)} solid ${error ? "#DC2626" : INK}`,
                  color: error ? "#DC2626" : INK,
                }}
              />
            ))}
          </div>

          {/* Fixed-height slot — status text must not shift the PIN row. */}
          <div style={{ height: u(70), marginTop: u(16), maxWidth: u(640) }}>
            {error && (
              <p role="alert" className="font-medium text-red-600" style={{ fontSize: u(18) }}>
                {error}
              </p>
            )}
            {submitting && !error && (
              <p className="font-medium opacity-60" style={{ fontSize: u(18) }}>
                Checking…
              </p>
            )}
            {!error && !submitting && showUniversalHint && (
              <p className="font-medium opacity-60" style={{ fontSize: u(18) }}>
                No staff added yet — use <span className="font-bold">0000</span> to continue, then
                add your team under Staff.
              </p>
            )}
          </div>
        </div>

        <img
          src="/bottom-illustration.png"
          alt=""
          aria-hidden="true"
          className="absolute left-0 w-full select-none"
          style={{ bottom: u(45) }}
        />
      </div>
    </div>
  );
}
