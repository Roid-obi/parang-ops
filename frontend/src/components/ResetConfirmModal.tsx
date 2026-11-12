import { useState } from "react";
import { X, ShieldAlert } from "lucide-react";

interface ResetConfirmModalProps {
  /** e.g. "Reset Stock Data", "Reset Category List". */
  title: string;
  /** The exact phrase the user must type — this app's convention is
   * "confirm reset {menu name}" (all lowercase), e.g. "confirm reset
   * stock list", "confirm reset suppliers". */
  confirmationPhrase: string;
  /** The specific, honest warning text for THIS menu's reset — what
   * gets deleted, what's protected/detached instead of blocked. */
  warningText: string;
  /** Performs the actual reset call for whichever menu this modal was
   * opened from (e.g. resetStockData, resetCategoryListData,
   * resetProductsData, resetSuppliersData) — kept as a prop rather
   * than importing one fixed API function, so this one component
   * serves every Master Data menu's Reset button instead of each
   * needing its own near-identical copy. */
  onConfirm: (confirmationText: string) => Promise<{ message: string }>;
  onClose: () => void;
  /** Fires after a successful reset so the page can reload its list. */
  onReset: () => void;
}

/** Confirms a destructive Reset action by having the user type an
 * exact confirmation phrase, rather than a 4-digit PIN — irreversible,
 * so this asks for a deliberate typed acknowledgment instead of a
 * quick 4-key tap. One shared component for every Master Data menu's
 * Reset button (Stock List, Category List, Products, Suppliers) —
 * see each menu's own `RESET_CONFIRMATION_PHRASE` constant and backend
 * reset* controller function for the matching server-side check. */
export default function ResetConfirmModal({
  title,
  confirmationPhrase,
  warningText,
  onConfirm,
  onClose,
  onReset,
}: ResetConfirmModalProps) {
  const [confirmationText, setConfirmationText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const isMatch = confirmationText.trim().toLowerCase() === confirmationPhrase;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isMatch) {
      setError(`Type "${confirmationPhrase}" exactly to confirm.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await onConfirm(confirmationText);
      setResult(res.message);
      onReset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-sm animate-scale-in">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">{title}</h2>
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
                className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
            <div className="flex items-start gap-3 bg-status-lowBg rounded-md px-3 py-3">
              <ShieldAlert className="w-5 h-5 text-status-low shrink-0 mt-0.5" />
              <p className="text-sm text-status-low">{warningText}</p>
            </div>

            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">
                Type <span className="font-mono font-semibold">{confirmationPhrase}</span> to confirm
              </span>
              <input
                type="text"
                value={confirmationText}
                onChange={(e) => setConfirmationText(e.target.value)}
                placeholder={confirmationPhrase}
                className="input font-mono"
                autoFocus
                autoComplete="off"
              />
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
                disabled={submitting || !isMatch}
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
