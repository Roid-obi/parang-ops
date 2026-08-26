import { useState } from "react";
import { X, ShoppingCart } from "lucide-react";
import { RawIngredient } from "../types/ingredient";
import { RecordPurchaseForm } from "../types/rawIngredientStock";
import { recordPurchase } from "../api/ingredients";

const EMPTY_FORM: RecordPurchaseForm = {
  quantity: "",
  totalPrice: "",
  purchasedBy: "",
  note: "",
};

interface RecordPurchaseModalProps {
  ingredient: RawIngredient;
  onClose: () => void;
  onSaved: (ingredient: RawIngredient) => void;
}

export default function RecordPurchaseModal({
  ingredient,
  onClose,
  onSaved,
}: RecordPurchaseModalProps) {
  const [form, setForm] = useState<RecordPurchaseForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField<K extends keyof RecordPurchaseForm>(
    key: K,
    value: RecordPurchaseForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const qty = Number(form.quantity) || 0;
  const price = Number(form.totalPrice) || 0;
  const newStok = ingredient.stok + qty;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.quantity || qty <= 0) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (form.totalPrice === "" || price < 0) {
      setError("Total price is required.");
      return;
    }
    if (!form.purchasedBy.trim()) {
      setError("Purchased by is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = await recordPurchase(ingredient.id, form);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-start justify-between px-6 py-4 border-b border-parang-divider">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-full bg-info-container flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4 text-parang-text" />
            </span>
            <div>
              <h2 className="font-semibold text-parang-text">Record Purchase</h2>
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

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Quantity" required>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.quantity}
                  onChange={(e) => updateField("quantity", e.target.value)}
                  placeholder="0"
                  className="input"
                />
                <span className="text-sm text-parang-subtle font-mono whitespace-nowrap">
                  {ingredient.satuan}
                </span>
              </div>
            </Field>
            <Field label="Total Price (Rp)" required>
              <input
                type="number"
                min="0"
                value={form.totalPrice}
                onChange={(e) => updateField("totalPrice", e.target.value)}
                placeholder="e.g. 125000"
                className="input"
              />
            </Field>
          </div>

          <Field label="Purchased By" required>
            <input
              type="text"
              value={form.purchasedBy}
              onChange={(e) => updateField("purchasedBy", e.target.value)}
              placeholder="Staff name"
              className="input"
            />
          </Field>

          <Field label="Note">
            <input
              type="text"
              value={form.note}
              onChange={(e) => updateField("note", e.target.value)}
              placeholder="e.g. Supplier name, invoice #"
              className="input"
            />
          </Field>

          {qty > 0 && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              New stock after this purchase:{" "}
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
              className="px-4 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Record Purchase"}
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
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
    </label>
  );
}
