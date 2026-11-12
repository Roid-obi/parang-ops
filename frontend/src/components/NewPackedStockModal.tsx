import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, X, User } from "lucide-react";
import { NewPackedStockForm } from "../types/packedStock";
import { RepackedItem } from "../types/repackedItem";
import { fetchAllRepackedItems } from "../api/repackedItems";
import { createPackedStock } from "../api/packedStock";
import { useAuth } from "../context/AuthContext";
import Combobox from "./Combobox";
import useLockBodyScroll from "./useLockBodyScroll";

const EMPTY_FORM: NewPackedStockForm = {
  repackedItemId: "",
  qty: "",
  repackedBy: "",
  repackedAt: "",
};

interface NewPackedStockModalProps {
  onClose: () => void;
  onSaved: () => void;
  onBack?: () => void;
}

/**
 * Records an actual repacking RUN against a definition from Master
 * Data › Repacked Items.
 *
 * Almost nothing here is typed: picking the Repacked Item fills in its
 * Source Stock Item and Weight per Pack (both read-only — they belong
 * to the definition, and the server derives them again from
 * `repackedItemId` rather than trusting anything posted), and Repacked
 * By comes from the PIN-unlocked staff member. Only Qty and the date
 * are entered by hand. That's the whole point of the Repacked Items
 * split: a run can't disagree with the definition it claims to be.
 */
export default function NewPackedStockModal({
  onClose,
  onSaved,
  onBack,
}: NewPackedStockModalProps) {
  useLockBodyScroll();
  const { staff } = useAuth();
  const [repackedItems, setRepackedItems] = useState<RepackedItem[]>([]);
  const [form, setForm] = useState<NewPackedStockForm>(() => ({
    ...EMPTY_FORM,
    repackedBy: staff?.nickname ?? "",
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Only ACTIVE definitions can be repacked — an inactive one is
    // retired, and the server refuses a run against it anyway, so it
    // shouldn't be offered here in the first place.
    fetchAllRepackedItems()
      .then((items) => setRepackedItems(items.filter((i) => i.status === "ACTIVE")))
      .catch((err) => console.error("Failed to load repacked items:", err));
  }, []);

  const selected = useMemo(
    () => repackedItems.find((i) => i.id === form.repackedItemId),
    [repackedItems, form.repackedItemId]
  );

  const qty = Number(form.qty) || 0;
  const totalWeight = selected ? qty * selected.packSize : 0;
  // What this run takes from each source — one line for a plain repack,
  // several for a blend.
  const usage = (selected?.ingredients ?? []).map((line) => ({
    ...line,
    needed: qty * line.quantity,
  }));
  const shortages = usage.filter((line) => line.needed > line.stok);
  const notEnoughStock = shortages.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.repackedItemId) {
      setError("Select a repacked item.");
      return;
    }
    if (!form.qty || qty <= 0) {
      setError("Qty must be greater than 0.");
      return;
    }
    if (selected && notEnoughStock) {
      setError(
        `Not enough stock: ${shortages
          .map((line) => `only ${line.stok} ${line.unit} of "${line.name}" available`)
          .join("; ")}.`
      );
      return;
    }
    if (!form.repackedBy.trim()) {
      setError(
        "Couldn't detect the logged-in staff member — please lock the app and re-enter your PIN."
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createPackedStock(form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b-2 border-parang-text sticky top-0 bg-white">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="text-parang-subtle hover:text-parang-text"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h2 className="text-2xl font-bold text-parang-text">New Packed Stock</h2>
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
          {/* Section rule, per the reference: a label with a hairline
              running out to the right edge. */}
          <div className="flex items-center gap-4">
            <p className="text-lg font-semibold text-parang-text whitespace-nowrap">Item Packed</p>
            <span className="flex-1 border-t border-parang-divider" />
          </div>

          <Field label="Repacked Item" required>
            <Combobox
              options={repackedItems.map((item) => ({
                value: item.id,
                label: item.name,
                meta: `${item.packSize} ${item.baseUnit} · from ${item.sourceItemName}`,
              }))}
              value={form.repackedItemId}
              onChange={(v) => setForm((p) => ({ ...p, repackedItemId: v }))}
              placeholder="Search repacked items…"
              emptyMessage="No repacked item matches"
            />
          </Field>

          {repackedItems.length === 0 && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              No active repacked items yet — define one on Master Data › Repacked Items first.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px_140px] gap-4">
            <Field
              label={selected?.isBlend ? "Source Stock Items" : "Source Stock Item"}
              hint="From the repacked item — not editable here."
            >
              <input
                type="text"
                readOnly
                value={selected?.sourceItemName || "None"}
                className="input bg-gray-50 text-parang-subtle"
              />
            </Field>

            <Field label="Weight per Pack" hint="The repacked item's own pack size.">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={selected ? selected.packSize : "0"}
                  className="input bg-gray-50 text-parang-subtle font-mono"
                />
                <span className="text-sm text-parang-subtle whitespace-nowrap shrink-0">
                  {selected?.baseUnit || "—"}
                </span>
              </div>
            </Field>

            <Field label="Qty" required>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={form.qty}
                  onChange={(e) => setForm((p) => ({ ...p, qty: e.target.value }))}
                  placeholder="0"
                  className="input font-mono"
                />
                <span className="text-sm text-parang-subtle whitespace-nowrap shrink-0">pcs</span>
              </div>
            </Field>
          </div>

          {selected && totalWeight > 0 && (
            <div
              className={`text-xs rounded-md px-3 py-2 space-y-0.5 ${
                notEnoughStock
                  ? "text-status-low bg-status-lowBg"
                  : "text-parang-subtle bg-info-container"
              }`}
            >
              {usage.map((line) => (
                <p key={line.rawIngredientId}>
                  This will use {line.needed.toLocaleString("id-ID")} {line.unit} of "{line.name}" (
                  {line.stok.toLocaleString("id-ID")} {line.unit} currently available).
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Repacked By" hint="From your logged-in PIN — see Staff.">
              <div className="relative">
                <input
                  type="text"
                  readOnly
                  value={staff ? `${staff.nickname} (${staff.fullName})` : ""}
                  className="input bg-gray-50 text-parang-subtle pr-10"
                />
                <User className="w-4 h-4 text-parang-subtle absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </Field>

            <Field label="Date Repacked">
              <input
                type="date"
                value={form.repackedAt}
                onChange={(e) => setForm((p) => ({ ...p, repackedAt: e.target.value }))}
                className="input"
              />
            </Field>
          </div>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-parang-divider">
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
              {submitting ? "Saving..." : "Save Item"}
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
      {hint && <span className="block text-xs text-parang-subtle mt-1 normal-case">{hint}</span>}
    </label>
  );
}
