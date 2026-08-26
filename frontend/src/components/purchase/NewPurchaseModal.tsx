import { useEffect, useState } from "react";
import { X, Trash2, Plus } from "lucide-react";
import {
  InventoryItemDropdownOption,
  PurchaseFormState,
  Staff,
  Supplier,
  emptyPurchaseForm,
  emptyPurchaseLine,
} from "../../types/purchase";
import { fetchSuppliers } from "../../api/suppliers";
import { fetchStaff } from "../../api/staff";
import { fetchInventoryItemDropdown } from "../../api/inventoryItems";
import { submitPurchase } from "../../api/purchases";

interface NewPurchaseModalProps {
  onClose: () => void;
  onSaved: () => void;
}

export default function NewPurchaseModal({ onClose, onSaved }: NewPurchaseModalProps) {
  const [form, setForm] = useState<PurchaseFormState>(emptyPurchaseForm());
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [items, setItems] = useState<InventoryItemDropdownOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSuppliers().then(setSuppliers).catch(console.error);
    fetchStaff().then(setStaff).catch(console.error);
    fetchInventoryItemDropdown().then(setItems).catch(console.error);
  }, []);

  const totalPrice = form.lines.reduce(
    (sum, line) => sum + (Number(line.orderedQty) || 0) * (Number(line.unitPrice) || 0),
    0
  );

  function updateLine(index: number, patch: Partial<(typeof form.lines)[number]>) {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    }));
  }

  function addLine() {
    setForm((prev) => ({ ...prev, lines: [...prev.lines, emptyPurchaseLine()] }));
  }

  function removeLine(index: number) {
    setForm((prev) => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.supplierId || !form.orderedById || !form.orderedAt) {
      setError("Supplier, Purchased By, and Date Purchased are required.");
      return;
    }
    for (const line of form.lines) {
      if (!line.itemId || !line.orderedQty || (!line.unitPrice && !line.isComplimentary)) {
        setError("Every line needs an item, quantity, and price.");
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      await submitPurchase(form, "PLANNED");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save purchase.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">New Purchase</h2>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          <Field label="Supplier" required>
            <select
              value={form.supplierId ?? ""}
              onChange={(e) => setForm((p) => ({ ...p, supplierId: e.target.value || null }))}
              className="input"
            >
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>

          <div>
            <h3 className="font-semibold text-parang-text mb-3 pb-2 border-b border-parang-divider">
              Items Purchased
            </h3>
            <div className="space-y-4">
              {form.lines.map((line, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-parang-text mb-1">Item</label>
                    <select
                      value={line.itemId ?? ""}
                      onChange={(e) => {
                        const selected = items.find((it) => it.id === e.target.value);
                        updateLine(i, { itemId: e.target.value || null, itemName: selected?.name ?? "" });
                      }}
                      className="input"
                    >
                      <option value="">Select item...</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>{it.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="w-24">
                    <label className="block text-xs font-medium text-parang-text mb-1">Qty</label>
                    <input
                      type="number"
                      value={line.orderedQty}
                      onChange={(e) => updateLine(i, { orderedQty: e.target.value })}
                      placeholder="0"
                      className="input"
                    />
                  </div>
                  <div className="w-32">
                    <label className="block text-xs font-medium text-parang-text mb-1">Price/Unit</label>
                    <input
                      type="number"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(i, { unitPrice: e.target.value })}
                      placeholder="0"
                      className="input"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeLine(i)}
                    disabled={form.lines.length === 1}
                    className="p-2 text-status-error disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addLine}
              className="flex items-center gap-2 text-sm font-medium text-parang-text mt-3 hover:text-parang-textDeep"
            >
              <Plus className="w-4 h-4" />
              Add Another Item
            </button>
          </div>

          <Field label="Total Price (Auto)">
            <input
              readOnly
              value={`Rp ${totalPrice.toLocaleString("id-ID")}`}
              className="input bg-gray-50 font-mono"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Purchased By" required>
              <select
                value={form.orderedById}
                onChange={(e) => setForm((p) => ({ ...p, orderedById: e.target.value }))}
                className="input"
              >
                <option value="">Select staff...</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.nickname}</option>
                ))}
              </select>
            </Field>
            <Field label="Date Purchased" required>
              <input
                type="date"
                value={form.orderedAt}
                onChange={(e) => setForm((p) => ({ ...p, orderedAt: e.target.value }))}
                className="input"
              />
            </Field>
          </div>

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
              className="px-4 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save"}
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
      <span className="block text-sm font-medium text-parang-text mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
    </label>
  );
}
