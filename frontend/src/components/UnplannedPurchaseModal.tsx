import { useEffect, useState } from "react";
import { ArrowLeft, X, Plus, Trash2 } from "lucide-react";
import { UnplannedPurchaseForm, UnplannedPurchaseLineForm } from "../types/purchase";
import { IngredientTaxonomy } from "../types/ingredient";
import { Staff } from "../types/staff";
import { fetchIngredientTaxonomy } from "../api/ingredients";
import { fetchAllStaff } from "../api/staff";
import { createUnplannedPurchase } from "../api/purchases";
import Combobox from "./Combobox";
import PackPriceHelper from "./PackPriceHelper";

const EMPTY_LINE: UnplannedPurchaseLineForm = {
  namaBahan: "",
  stockCategory: "",
  subKategori: "",
  satuan: "",
  lowStockThreshold: "2",
  quantity: "",
  pricePerUnit: "",
};

const EMPTY_FORM: UnplannedPurchaseForm = {
  supplier: "",
  purchasedBy: "",
  purchasedAt: "",
  items: [EMPTY_LINE],
};

const ADD_NEW = "__add_new__";

interface UnplannedPurchaseModalProps {
  onClose: () => void;
  onSaved: () => void;
  onBack?: () => void;
}

export default function UnplannedPurchaseModal({
  onClose,
  onSaved,
  onBack,
}: UnplannedPurchaseModalProps) {
  const [form, setForm] = useState<UnplannedPurchaseForm>(EMPTY_FORM);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [taxonomy, setTaxonomy] = useState<IngredientTaxonomy>({
    categories: [],
    subCategories: [],
    suppliers: [],
    units: [],
  });
  // Per-row "type a new option" mode for the Type/Category/Unit dropdowns
  const [customField, setCustomField] = useState<
    Record<number, Partial<Record<"stockCategory" | "subKategori" | "satuan", boolean>>>
  >({});
  // Per-row "buying by pack" toggle — keyed by row index.
  const [packModeActive, setPackModeActive] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchIngredientTaxonomy()
      .then(setTaxonomy)
      .catch((err) => console.error("Failed to load category list:", err));
    fetchAllStaff()
      .then(setStaff)
      .catch((err) => console.error("Failed to load staff:", err));
  }, []);

  const staffOptions = staff.map((s) => ({ value: s.nickname, label: s.nickname, meta: s.fullName }));

  function updateItem(index: number, patch: Partial<UnplannedPurchaseLineForm>) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function setCustomMode(index: number, field: "stockCategory" | "subKategori" | "satuan", on: boolean) {
    setCustomField((prev) => ({ ...prev, [index]: { ...prev[index], [field]: on } }));
  }

  function addItem() {
    setForm((prev) => ({ ...prev, items: [...prev.items, EMPTY_LINE] }));
  }

  function removeItem(index: number) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== index) : prev.items,
    }));
    setCustomField((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
    setPackModeActive((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  }

  const totalPrice = form.items.reduce(
    (sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.pricePerUnit) || 0),
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.supplier.trim()) {
      setError("Supplier is required.");
      return;
    }
    if (!form.purchasedBy) {
      setError("Select who purchased this from Team & Attendance.");
      return;
    }
    if (
      form.items.some(
        (i) => !i.namaBahan.trim() || !i.satuan.trim() || !i.quantity || Number(i.quantity) <= 0
      )
    ) {
      setError("Every item needs a name, a unit, and a quantity greater than 0.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createUnplannedPurchase(form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" onClick={onBack} className="text-parang-subtle hover:text-parang-text">
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h2 className="text-lg font-semibold text-parang-text">Unplanned Purchase</h2>
          </div>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <Field label="Supplier" required>
            <input
              type="text"
              value={form.supplier}
              onChange={(e) => setForm((p) => ({ ...p, supplier: e.target.value }))}
              placeholder="e.g. Indomart"
              className="input"
            />
          </Field>

          <div>
            <p className="text-sm font-semibold text-parang-text mb-3 pb-2 border-b border-parang-divider">
              Items Purchased
            </p>
            <div className="space-y-4">
              {form.items.map((item, index) => {
                const custom = customField[index] ?? {};
                const isPackMode = packModeActive[index] ?? false;
                return (
                  <div key={index} className="rounded-lg border border-parang-divider p-3 space-y-3">
                    <div className="grid grid-cols-[1fr_90px_110px_auto] gap-2 items-end">
                      <Field label="Item">
                        <input
                          type="text"
                          value={item.namaBahan}
                          onChange={(e) => updateItem(index, { namaBahan: e.target.value })}
                          placeholder="Input Item"
                          className="input"
                        />
                      </Field>
                      <Field label={`Qty${item.satuan ? ` (${item.satuan})` : ""}`}>
                        <input
                          type="number"
                          step="0.01"
                          value={item.quantity}
                          disabled={isPackMode}
                          onChange={(e) => updateItem(index, { quantity: e.target.value })}
                          placeholder="0"
                          className="input disabled:bg-gray-50 disabled:text-parang-subtle"
                        />
                      </Field>
                      <Field label={`Price${item.satuan ? `/${item.satuan}` : "/Unit"}`}>
                        <input
                          type="number"
                          value={item.pricePerUnit}
                          disabled={isPackMode}
                          onChange={(e) => updateItem(index, { pricePerUnit: e.target.value })}
                          placeholder="0"
                          className="input disabled:bg-gray-50 disabled:text-parang-subtle"
                        />
                      </Field>
                      <button
                        type="button"
                        onClick={() => removeItem(index)}
                        className="text-status-error hover:bg-status-lowBg rounded-md p-2"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <PackPriceHelper
                      satuan={item.satuan}
                      withQuantity
                      active={isPackMode}
                      onActiveChange={(active) =>
                        setPackModeActive((prev) => ({ ...prev, [index]: active }))
                      }
                      onCompute={(result) => {
                        if (result) {
                          updateItem(index, {
                            quantity: String(result.quantity),
                            pricePerUnit: String(Math.round(result.pricePerUnit)),
                          });
                        }
                      }}
                      // No reference price here — this is a genuinely new/
                      // untracked item, so there's nothing to compare against.
                    />
                    <div className="grid grid-cols-4 gap-2">
                      {/* Type == stockCategory (Stock List's own "Category" — broad grouping) */}
                      <Field label="Type">
                        {custom.stockCategory ? (
                          <input
                            type="text"
                            autoFocus
                            value={item.stockCategory}
                            onChange={(e) => updateItem(index, { stockCategory: e.target.value })}
                            onBlur={() => {
                              if (!item.stockCategory) setCustomMode(index, "stockCategory", false);
                            }}
                            placeholder="New type"
                            className="input"
                          />
                        ) : (
                          <select
                            value={item.stockCategory}
                            onChange={(e) => {
                              if (e.target.value === ADD_NEW) {
                                setCustomMode(index, "stockCategory", true);
                                updateItem(index, { stockCategory: "" });
                              } else {
                                updateItem(index, { stockCategory: e.target.value });
                              }
                            }}
                            className="input"
                          >
                            <option value="">Select</option>
                            {taxonomy.categories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                            <option value={ADD_NEW}>+ Add new…</option>
                          </select>
                        )}
                      </Field>
                      {/* Category == subKategori (Stock List's own "Sub-Category" — specific grouping) */}
                      <Field label="Category">
                        {custom.subKategori ? (
                          <input
                            type="text"
                            autoFocus
                            value={item.subKategori}
                            onChange={(e) => updateItem(index, { subKategori: e.target.value })}
                            onBlur={() => {
                              if (!item.subKategori) setCustomMode(index, "subKategori", false);
                            }}
                            placeholder="New category"
                            className="input"
                          />
                        ) : (
                          <select
                            value={item.subKategori}
                            onChange={(e) => {
                              if (e.target.value === ADD_NEW) {
                                setCustomMode(index, "subKategori", true);
                                updateItem(index, { subKategori: "" });
                              } else {
                                updateItem(index, { subKategori: e.target.value });
                              }
                            }}
                            className="input"
                          >
                            <option value="">Select</option>
                            {taxonomy.subCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                            <option value={ADD_NEW}>+ Add new…</option>
                          </select>
                        )}
                      </Field>
                      <Field label="Unit">
                        {custom.satuan ? (
                          <input
                            type="text"
                            autoFocus
                            value={item.satuan}
                            onChange={(e) => updateItem(index, { satuan: e.target.value })}
                            onBlur={() => {
                              if (!item.satuan) setCustomMode(index, "satuan", false);
                            }}
                            placeholder="New unit"
                            className="input"
                          />
                        ) : (
                          <select
                            value={item.satuan}
                            onChange={(e) => {
                              if (e.target.value === ADD_NEW) {
                                setCustomMode(index, "satuan", true);
                                updateItem(index, { satuan: "" });
                              } else {
                                updateItem(index, { satuan: e.target.value });
                              }
                            }}
                            className="input"
                          >
                            <option value="">Select</option>
                            {taxonomy.units.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                            <option value={ADD_NEW}>+ Add new…</option>
                          </select>
                        )}
                      </Field>
                      <Field label="Low Stock Trigger">
                        <input
                          type="number"
                          step="0.01"
                          value={item.lowStockThreshold}
                          onChange={(e) => updateItem(index, { lowStockThreshold: e.target.value })}
                          placeholder="0"
                          className="input"
                        />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={addItem}
              className="flex items-center gap-2 text-sm font-medium text-parang-text mt-3 hover:underline"
            >
              <Plus className="w-4 h-4" />
              Add Another Item
            </button>
          </div>

          <Field label="Total Price (Auto)">
            <input
              type="text"
              readOnly
              value={`Rp ${totalPrice.toLocaleString("id-ID")}`}
              className="input bg-info-container text-parang-text"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Purchased By" required hint="From Team & Attendance.">
              <Combobox
                options={staffOptions}
                value={form.purchasedBy}
                onChange={(v) => setForm((p) => ({ ...p, purchasedBy: v }))}
                placeholder="e.g. Einstein Permata H"
                emptyMessage="No staff match"
              />
            </Field>
            <Field label="Date Purchased">
              <input
                type="date"
                value={form.purchasedAt}
                onChange={(e) => setForm((p) => ({ ...p, purchasedAt: e.target.value }))}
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
              className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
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
  hint,
  children,
}: {
  label?: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      {label && (
        <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
          {label}
          {required && <span className="text-status-low"> *</span>}
        </span>
      )}
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1 normal-case font-normal">{hint}</span>}
    </label>
  );
}
