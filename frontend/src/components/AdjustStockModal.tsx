import { useState } from "react";
import { X, SlidersHorizontal } from "lucide-react";
import { RawIngredient } from "../types/ingredient";
import { RecordAdjustmentForm } from "../types/rawIngredientStock";
import { recordAdjustment } from "../api/ingredients";

const EMPTY_FORM: RecordAdjustmentForm = {
  quantityDelta: "",
  recordedBy: "",
  note: "",
};

interface AdjustStockModalProps {
  ingredient: RawIngredient;
  onClose: () => void;
  onSaved: (ingredient: RawIngredient) => void;
}

export default function AdjustStockModal({
  ingredient,
  onClose,
  onSaved,
}: AdjustStockModalProps) {
  const [form, setForm] = useState<RecordAdjustmentForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField<K extends keyof RecordAdjustmentForm>(
    key: K,
    value: RecordAdjustmentForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const delta = Number(form.quantityDelta) || 0;
  const newStok = Math.max(0, ingredient.stok + delta);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.quantityDelta || delta === 0) {
      setError("Enter a non-zero amount — positive to add, negative to remove.");
      return;
    }
    if (!form.recordedBy.trim()) {
      setError("Recorded by is required.");
      return;
    }
    if (!form.note.trim()) {
      setError("A reason is required for every stock adjustment.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = await recordAdjustment(ingredient.id, form);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in">
        <div className="flex items-start justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-full bg-info-container flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-parang-text" />
            </span>
            <div>
              <h2 className="font-semibold text-parang-text">Adjust Stock</h2>
              <p className="text-sm text-parang-subtle">{ingredient.namaBahan}</p>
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

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
          <Field
            label="Quantity Change"
            required
            hint={`Positive to add (e.g. found extra stock), negative to remove (e.g. spoilage found during a count). Current: ${ingredient.stok} ${ingredient.satuan}.`}
          >
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.01"
                value={form.quantityDelta}
                onChange={(e) => updateField("quantityDelta", e.target.value)}
                placeholder="e.g. -0.5 or 1.2"
                className="input"
              />
              <span className="text-sm text-parang-subtle font-mono whitespace-nowrap">
                {ingredient.satuan}
              </span>
            </div>
          </Field>

          <Field label="Recorded By" required>
            <input
              type="text"
              value={form.recordedBy}
              onChange={(e) => updateField("recordedBy", e.target.value)}
              placeholder="Staff name"
              className="input"
            />
          </Field>

          <Field label="Reason" required hint="Required — explain why this correction is needed.">
            <input
              type="text"
              value={form.note}
              onChange={(e) => updateField("note", e.target.value)}
              placeholder="e.g. Stock count found 0.5kg short"
              className="input"
            />
          </Field>

          {form.quantityDelta && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              New stock after this adjustment:{" "}
              <span className="font-semibold text-parang-text">
                {newStok} {ingredient.satuan}
              </span>
            </p>
          )}

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-parang-divider">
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
              className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Adjustment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
