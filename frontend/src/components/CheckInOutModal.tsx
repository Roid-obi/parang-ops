import { useEffect, useRef, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { Staff } from "../types/staff";
import { fetchAllStaff } from "../api/staff";
import { checkIn, checkOut } from "../api/attendance";

interface CheckInOutModalProps {
  mode: "check-in" | "check-out";
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function CheckInOutModal({ mode, onClose, onDone }: CheckInOutModalProps) {
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [staffId, setStaffId] = useState("");
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    fetchAllStaff()
      .then(setStaffList)
      .catch(() => setError("Failed to load staff list."));
  }, []);

  function updateDigit(index: number, value: string) {
    const clean = value.replace(/[^0-9]/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (clean && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  async function handleConfirm() {
    const pin = digits.join("");
    if (!staffId) {
      setError("Please select a staff member.");
      return;
    }
    if (pin.length !== 4) {
      setError("Please enter your full 4-digit PIN.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const action = mode === "check-in" ? checkIn : checkOut;
      const log = await action(staffId, pin);
      const staffName = staffList.find((s) => s.id === staffId)?.nickname ?? "Staff";
      onDone(
        mode === "check-in"
          ? `${staffName} checked in successfully.`
          : `${staffName} checked out — ${log.totalMinutes ?? 0} minutes logged.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const title = mode === "check-in" ? "Confirm Check In" : "Confirm Check Out";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in">
        <div className="flex items-start justify-between px-4 sm:px-6 py-5 border-b border-parang-divider">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-full bg-info-container flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-parang-text" />
            </span>
            <div>
              <h2 className="font-semibold text-parang-text">Staff Verification</h2>
              <p className="text-sm text-parang-subtle">Required to process attendance log</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-5">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
              Select Staff Member
            </span>
            <select
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              className="input"
            >
              <option value="">Select name...</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nickname} — {s.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">
                4-Digit Security PIN
              </span>
              <button
                type="button"
                onClick={() => setShowForgotNote((v) => !v)}
                className="text-xs font-medium text-parang-text underline"
              >
                Forgot PIN?
              </button>
            </div>
            <div className="flex gap-3">
              {digits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => (inputRefs.current[i] = el)}
                  type="password"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => updateDigit(i, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(i, e)}
                  className="w-14 h-14 text-center text-lg rounded-md border border-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400"
                />
              ))}
            </div>
            <p className="text-xs text-parang-subtle mt-2">
              Please enter your personal unique identification code.
            </p>
            {showForgotNote && (
              <p className="text-xs text-parang-text bg-info-container rounded-md px-3 py-2 mt-2">
                PIN resets aren't self-service yet — contact your manager to reset it.
              </p>
            )}
          </div>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider bg-gray-50 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            {submitting ? "Verifying..." : title}
          </button>
        </div>
      </div>
    </div>
  );
}
