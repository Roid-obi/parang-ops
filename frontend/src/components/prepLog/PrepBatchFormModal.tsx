import { useState } from "react";
import { X, Trash2 } from "lucide-react";
import { PrepBatch, PrepBatchForm } from "../../types/prepLog";
import { createPrepBatch, deletePrepBatch, updatePrepBatch } from "../../api/prepBatches";
import useLockBodyScroll from "../useLockBodyScroll";
import { MONTH_NAMES, defaultNewBatchRange } from "./prepBatchUtils";

interface PrepBatchFormModalProps {
  year: number;
  /** 1–12 */
  month: number;
  /** The month's existing batches — used for the next number and the
   * suggested dates of a new one. */
  batches: PrepBatch[];
  /** Present = edit that batch; absent = "+ Batch". */
  editing?: PrepBatch | null;
  onClose: () => void;
  /** Called with the saved batch, or null after a delete. */
  onSaved: (batch: PrepBatch | null) => void;
}

/**
 * Create or edit one month's batch. The number is assigned by the
 * server (shown here only as a preview); the date range is typed by
 * hand and deliberately unconstrained — it may overlap other batches.
 */
export default function PrepBatchFormModal({
  year,
  month,
  batches,
  editing,
  onClose,
  onSaved,
}: PrepBatchFormModalProps) {
  useLockBodyScroll();
  const [form, setForm] = useState<PrepBatchForm>(() =>
    editing
      ? { startDate: editing.startDate, endDate: editing.endDate, notes: editing.notes ?? "" }
      : { ...defaultNewBatchRange(year, month, batches), notes: "" }
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextNumber = editing
    ? editing.batchNumber
    : batches.reduce((max, b) => Math.max(max, b.batchNumber), 0) + 1;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.startDate || !form.endDate) {
      setError("Fill in both the start and end date.");
      return;
    }
    if (form.endDate < form.startDate) {
      setError("End date can't be before the start date.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const saved = editing
        ? await updatePrepBatch(editing.id, form)
        : await createPrepBatch(year, month, form);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editing) return;
    if (!window.confirm(`Delete Batch ${editing.batchNumber}?`)) return;
    setSubmitting(true);
    setError(null);
    try {
      await deletePrepBatch(editing.id);
      onSaved(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete batch.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">
              {editing ? `Edit Batch ${nextNumber}` : `New Batch ${nextNumber}`}
            </h2>
            <p className="text-sm text-parang-subtle">
              {MONTH_NAMES[month - 1]} {year}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">
                Start Date <span className="text-status-low">*</span>
              </span>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
                className="input"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">
                End Date <span className="text-status-low">*</span>
              </span>
              <input
                type="date"
                value={form.endDate}
                min={form.startDate || undefined}
                onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
                className="input"
              />
            </label>
          </div>
          <p className="text-xs text-parang-subtle -mt-2">
            Dates are free — they may overlap another batch's range.
          </p>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">Notes</span>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Optional"
              className="input"
            />
          </label>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-parang-divider">
            {editing ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting || editing.logCount > 0}
                title={
                  editing.logCount > 0
                    ? `${editing.logCount} prep log(s) are filed under this batch`
                    : undefined
                }
                className="flex items-center gap-1.5 text-sm font-medium text-status-error hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
              >
                {submitting ? "Saving..." : editing ? "Save Changes" : "Add Batch"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
