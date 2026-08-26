import { useEffect, useState } from "react";
import { X, Trash2, Plus } from "lucide-react";
import {
  InventoryItemDropdownOption,
  PurchaseFormState,
  Staff,
  emptyPurchaseForm,
  emptyPurchaseLine,
} from "../../types/purchase";
import { fetchStaff } from "../../api/staff";
import { fetchInventoryItemDropdown } from "../../api/inventoryItems";
import { submitPurchase } from "../../api/purchases";

const TYPE_OPTIONS = ["Bahan Baku", "Kemasan", "Alat", "Lainnya"];
const UNIT_OPTIONS = ["kg", "g", "L", "ml", "pcs", "ctn", "btl"];

interface UnplannedPurchaseModalProps {
  onClose: () => void;
  onSaved: () => void;
}

export default function UnplannedPurchaseModal({ onClose, onSaved }: UnplannedPurchaseModalProps) {
  const [form, setForm] = useState<PurchaseFormState>(emptyPurchaseForm());
  const [staff, setStaff] = useState<Staff[]>([]);
  const [existingItems, setExistingItems] = useState<InventoryItemDropdownOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateNotices, setDuplicateNotices] = useState<string[]>([]);

  useEffect(() => {
    fetchStaff().then(setStaff).catch(console.error);
    fetchInventoryItemDropdown().then(setExistingItems).catch(console.error);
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

  /** Warn (don't block) if the typed name matches an existing item — spec §2.2.2. */
  function checkDuplicate(index: number, name: string) {
    const match = existingItems.find(
      (it) => it.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (match) {
      updateLine(index, { itemId: match.id });
    } else {
      updateLine(index, { itemId: null });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.supplierName || !form.orderedById || !form.orderedAt) {
      setError("Supplier, Purchased By, and Date Purchased are required.");
      return;
    }
    for (const line of form.lines) {
      if (!line.itemName || !line.orderedQty || (!line.unitPrice && !line.isComplimentary)) {
        setError("Every line needs a name, quantity, and price.");
        return;
      }
      if (!line.itemId && (!line.newItemType || !line.newItemUnit || !line.newItemLowStockTrigger)) {
        setError(
          `"${line.itemName}" is a new item — Type, Unit, and Low Stock Trigger are required for it.`
        );
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await submitPurchase(form, "UNPLANNED");
      setDuplicateNotices(result.duplicateWarnings);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save purchase log.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">Unplanned Purchase</h2>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          <Field label="Supplier" required>
            <input
              type="text"
              value={form.supplierName}
              onChange={(e) => setForm((p) => ({ ...p, supplierName: e.target.value, supplierId: null }))}
              placeholder="e.g. Indomart"
              className="input"
            />
          </Field>

          <div>
            <h3 className="font-semibold text-parang-text mb-3 pb-2 border-b border-parang-divider">
              Items Purchased
            </h3>
            <div className="space-y-5">
              {form.lines.map((line, i) => (
                <div key={i} className="border border-parang-outline/40 rounded-lg p-3">
                  <div className="flex items-end gap-2 mb-3">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-parang-text mb-1">Item</label>
                      <input
                        type="text"
                        value={line.itemName}
                        onChange={(e) => {
                          updateLine(i, { itemName: e.target.value });
                          checkDuplicate(i, e.target.value);
                        }}
                        placeholder="Input item name..."
                        className="input"
                      />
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

                  {line.itemId ? (
                    <p className="text-xs text-info-container bg-info-container/40 text-parang-neutral rounded-md px-2 py-1.5">
                      Matches an existing item — stock will be added to it, no new item created.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-parang-text mb-1">Type</label>
                        <select
                          value={line.newItemType}
                          onChange={(e) => updateLine(i, { newItemType: e.target.value })}
                          className="input"
                        >
                          <option value="">Select...</option>
                          {TYPE_OPTIONS.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-parang-text mb-1">Unit</label>
                        <select
                          value={line.newItemUnit}
                          onChange={(e) => updateLine(i, { newItemUnit: e.target.value })}
                          className="input"
                        >
                          <option value="">Select...</option>
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-parang-text mb-1">
                          Low Stock Trigger
                        </label>
                        <input
                          type="number"
                          value={line.newItemLowStockTrigger}
                          onChange={(e) => updateLine(i, { newItemLowStockTrigger: e.target.value })}
                          placeholder="0"
                          className="input"
                        />
                      </div>
                    </div>
                  )}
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
          {duplicateNotices.map((notice, i) => (
            <p key={i} className="text-sm text-parang-neutral bg-gray-50 rounded-md px-3 py-2">
              {notice}
            </p>
          ))}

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
              {submitting ? "Saving..." : "Save Log"}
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
