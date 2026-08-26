import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { setLoginPin, clearLoginPin } from "../api/auth";
import { Staff } from "../types/staff";

const PIN_LENGTH = 6;

interface SetStaffPinModalProps {
  staff: Staff;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Sets or changes ONE staff member's app-unlock PIN (PinGate) — opened
 * from Staff Details. Distinct from the bootstrap flow in PinGate.tsx
 * (which only runs once, before anyone can unlock the app at all);
 * this is the normal ongoing path for onboarding a new hire's PIN or
 * changing an existing one, used by someone who's already unlocked
 * the app.
 */
export default function SetStaffPinModal({ staff, onClose, onSaved }: SetStaffPinModalProps) {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [stage, setStage] = useState<"pin" | "confirm">("pin");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  async function handleSubmit(finalPin: string) {
    setSubmitting(true);
    setError(null);
    try {
      await setLoginPin(staff.id, finalPin);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to set PIN.");
      setSubmitting(false);
    }
  }

  function pressDigit(d: string) {
    if (submitting) return;
    setError(null);
    if (stage === "pin") {
      if (pin.length >= PIN_LENGTH) return;
      const next = pin + d;
      setPin(next);
      if (next.length === PIN_LENGTH) setStage("confirm");
    } else {
      if (confirmPin.length >= PIN_LENGTH) return;
      const next = confirmPin + d;
      setConfirmPin(next);
      if (next.length === PIN_LENGTH) {
        if (next === pin) {
          handleSubmit(next);
        } else {
          setError("PINs didn't match — try again.");
          setConfirmPin("");
        }
      }
    }
  }

  function backspace() {
    if (submitting) return;
    setError(null);
    if (stage === "confirm" && confirmPin.length === 0) {
      setStage("pin");
      setPin((prev) => prev.slice(0, -1));
    } else if (stage === "pin") {
      setPin((prev) => prev.slice(0, -1));
    } else {
      setConfirmPin((prev) => prev.slice(0, -1));
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (/^[0-9]$/.test(e.key)) pressDigit(e.key);
    else if (e.key === "Backspace") backspace();
  }

  async function handleClearPin() {
    const confirmed = window.confirm(
      `Remove ${staff.nickname}'s PIN? They won't be able to unlock the app themselves until someone sets a new one.`
    );
    if (!confirmed) return;
    setSubmitting(true);
    try {
      await clearLoginPin(staff.id);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove PIN.");
      setSubmitting(false);
    }
  }

  const activeDigits = stage === "pin" ? pin : confirmPin;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div
        ref={containerRef}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="bg-white rounded-lg shadow-xl w-full max-w-sm animate-scale-in outline-none"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">
            {staff.hasLoginPin ? "Change" : "Set"} {staff.nickname}'s PIN
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-6 flex flex-col items-center">
          <p className="text-sm text-parang-subtle mb-5">
            {stage === "pin" ? "Choose a 6-digit PIN" : "Type it again to confirm"}
          </p>

          <div className="flex items-center gap-3 mb-5">
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span
                key={i}
                className={`w-3 h-3 rounded-full border-2 transition-colors ${
                  i < activeDigits.length
                    ? error
                      ? "bg-red-500 border-red-500"
                      : "bg-accent-primary border-accent-primary"
                    : "border-parang-outline"
                }`}
              />
            ))}
          </div>

          <div className="h-6 mb-2">
            {error && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            )}
            {submitting && <p className="text-xs text-parang-subtle">Saving...</p>}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((d, i) =>
              d === "" ? (
                <span key={i} />
              ) : d === "back" ? (
                <button
                  key={i}
                  type="button"
                  onClick={backspace}
                  disabled={submitting || activeDigits.length === 0}
                  className="w-12 h-12 rounded-full flex items-center justify-center text-parang-subtle hover:bg-gray-100 disabled:opacity-40 mx-auto text-xs font-medium"
                >
                  ⌫
                </button>
              ) : (
                <button
                  key={i}
                  type="button"
                  onClick={() => pressDigit(d)}
                  disabled={submitting}
                  className="w-12 h-12 rounded-full bg-white border border-parang-outline/40 shadow-sm flex items-center justify-center text-base font-semibold text-parang-text hover:bg-gray-50 active:scale-95 transition-transform disabled:opacity-40 mx-auto"
                >
                  {d}
                </button>
              )
            )}
          </div>

          {staff.hasLoginPin && (
            <button
              type="button"
              onClick={handleClearPin}
              disabled={submitting}
              className="text-xs font-medium text-status-error hover:underline mt-6 disabled:opacity-40"
            >
              Remove PIN instead
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
