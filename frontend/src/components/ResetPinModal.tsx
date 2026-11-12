import { useState } from "react";
import { X, ShieldAlert } from "lucide-react";
import { resetStockData } from "../api/ingredients";

interface ResetPinModalProps {
  onClose: () => void;
  /** Fires after a successful reset so the page can reload its list. */
  onReset: () => void;
}

/** Confirms the Stock List "Reset" action with a 4-digit PIN that only
 * a CEO-position staff member has — see resetStockData in
 * ingredientController.ts. Destructive and irreversible, so this asks
 * for explicit confirmation on top of the PIN itself. */
export default function ResetPinModal({ onClose, onReset }: ResetPinModalProps) {
  const [pin, setPin] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pin.length !== 4) {
      setError("Enter the 4-digit CEO PIN.");
      return;
    }
    if (!confirmed) {
      setError("Confirm that you understand this can't be undone.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await resetStockData(pin);
      setResult(res.message);
      onReset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">Reset Stock Data</h2>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {result ? (
          <div className="px-4 sm:px-6 py-5 space-y-4">
            <p className="text-sm text-status-instock bg-status-instockBg rounded-md px-3 py-2">
              {result}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
            <div className="flex items-start gap-3 bg-status-lowBg rounded-md px-3 py-3">
              <ShieldAlert className="w-5 h-5 text-status-low shrink-0 mt-0.5" />
              <p className="text-sm text-status-low">
                This permanently deletes all stock planning data. Items still used in a
                recipe or with sales/prep history are kept automatically. This can't be
                undone.
              </p>
            </div>

            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">
                CEO PIN (4 digits)
              </span>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                placeholder="••••"
                className="input tracking-[0.5em] text-center font-mono"
                autoFocus
              />
            </label>

            <label className="flex items-start gap-2 text-sm text-parang-text">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              I understand this is permanent and can't be undone.
            </label>

            {error && (
              <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800 disabled:opacity-50"
              >
                {submitting ? "Resetting..." : "Reset Everything"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
