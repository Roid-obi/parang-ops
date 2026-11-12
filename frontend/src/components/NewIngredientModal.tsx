import { useEffect, useRef, useState } from "react";
import { X, ChevronDown, Trash2 } from "lucide-react";
import { NewIngredientForm, RawIngredient } from "../types/ingredient";
import { InventoryCategory } from "../types/category";
import { createIngredient, updateIngredient, fetchUnitUsageCount } from "../api/ingredients";
import { fetchAllInventoryCategories } from "../api/categories";
import Combobox from "./Combobox";
import CurrencyInput from "./CurrencyInput";
import useLockBodyScroll from "./useLockBodyScroll";

const EMPTY_FORM: NewIngredientForm = {
  namaBahan: "",
  brand: "",
  stockCategory: "",
  subKategori: "",
  inventoryCategoryId: "",
  costGroup: "SYRUPS_INGREDIENTS",
  satuan: "",
  planningUnit: "",
  weightPerPack: "",
  weightPerPackUnit: "",
  stockPlanned: "",
  lowStockThreshold: "2",
  lowStockThresholdUnit: "PURCHASE",
  pricePerUnit: "",
  supplier: "",
  supplierContact: "",
  tanggalExpired: "",
  imageUrl: "",
};

function ingredientToForm(ingredient: RawIngredient): NewIngredientForm {
  return {
    namaBahan: ingredient.namaBahan,
    brand: ingredient.brand ?? "",
    stockCategory: ingredient.stockCategory ?? "",
    subKategori: ingredient.subKategori ?? "",
    inventoryCategoryId: ingredient.inventoryCategoryId ?? "",
    costGroup: ingredient.costGroup,
    satuan: ingredient.satuan,
    planningUnit: ingredient.planningUnit ?? "",
    weightPerPack: ingredient.weightPerPack ? String(ingredient.weightPerPack) : "",
    weightPerPackUnit: ingredient.weightPerPackUnit ?? "",
    stockPlanned: String(ingredient.stockPlanned),
    lowStockThreshold: String(ingredient.lowStockThreshold ?? 2),
    lowStockThresholdUnit: ingredient.lowStockThresholdUnit ?? "PURCHASE",
    pricePerUnit: ingredient.pricePerUnit ? String(ingredient.pricePerUnit) : "",
    // No longer editable here — see the field's own comment further
    // down. Preserved unchanged on submit either way (buildUpdatePayload
    // always resends whatever's already in the form).
    supplier: ingredient.supplier ?? "",
    supplierContact: ingredient.supplierContact ?? "",
    tanggalExpired: ingredient.tanggalExpired
      ? ingredient.tanggalExpired.slice(0, 10)
      : "",
    imageUrl: ingredient.imageUrl ?? "",
  };
}

/** Base Unit options — the fine-grained unit Repacked Stock, Repacked
 * Items, and Products all draw from. These are the built-in defaults;
 * users can extend either list from the dropdown itself (see
 * UnitSelect / CUSTOM_UNIT_KEYS below). "buah" is here alongside the
 * metric units to match the Import Stock List template's own Base Unit
 * dropdown (gram, mL, pcs, buah). */
const BASE_UNITS = ["gram", "kg", "mL", "L", "pcs", "buah"];

/** Purchase Unit options — how this item is actually bought, a
 * different kind of unit than Base Unit (a container/count, not a
 * weight/volume). Extended with the kemasan units actually used in
 * Kopi Parang's real stock tracking (galon, botol, drigen, krat,
 * tabung, lusin, roll, batch, slop, karton, ons) so day-to-day entry
 * doesn't require "add new unit" for units already in daily use. */
const PURCHASE_UNITS = [
  "pack",
  "box",
  "sack",
  "carton",
  "unit",
  "galon",
  "botol",
  "drigen",
  "krat",
  "tabung",
  "lusin",
  "roll",
  "batch",
  "slop",
  "karton",
  "ons",
];

/** User-added units live in localStorage rather than a new table: they
 * are a per-device convenience list for these two dropdowns only —
 * the unit that actually matters is the plain string already stored on
 * each ingredient (`satuan`/`planningUnit`), which is unaffected by
 * whether the option is built-in or user-added. */
const CUSTOM_UNIT_KEYS = {
  base: "parang.customBaseUnits",
  purchase: "parang.customPurchaseUnits",
} as const;

function loadCustomUnits(storageKey: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((u) => typeof u === "string" && u.trim()) : [];
  } catch {
    return [];
  }
}

function saveCustomUnits(storageKey: string, units: string[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(units));
  } catch {
    // Storage unavailable (private mode / quota) — the unit still
    // applies to the item being edited, it just won't be remembered
    // for next time. Not worth blocking the save over.
  }
}

interface NewIngredientModalProps {
  onClose: () => void;
  onSaved: (ingredient: RawIngredient) => void;
  /** Pass an existing ingredient to switch the modal into edit mode. */
  ingredient?: RawIngredient;
}

/**
 * Stock List's "Add New Stock" / "Edit Stock" modal — a PLANNING
 * form. It only ever writes stockPlanned/pricePerUnit (this month's
 * target quantity and a reference price for budgeting), never actual
 * stok/hargaBeli — those start at 0/null on the server regardless of
 * what's typed here, and only move once a real purchase is recorded
 * on the Stock Purchase page. That's also why there's no Date
 * Purchased / Purchased By field here: nothing has actually been
 * bought yet at the point you're just planning for it.
 *
 * Rebuilt per an explicit follow-up request to match a new reference
 * screenshot: Base Unit and Purchase Unit are now both always-present,
 * parallel fields (no more optional "Buying by pack instead?" toggle —
 * every item now has both from the start), and Trigger Level's own
 * unit is a click-to-toggle between the two (not a dropdown) rather
 * than always mirroring Stock Planned's unit. Supplier/Contact Person
 * are no longer collected here at all — Stock List's own display now
 * reads that live off whichever real Supplier(s) (Master Data ›
 * Suppliers) are linked to this item instead (see
 * utils/supplierInfo.ts); the legacy `supplier`/`supplierContact`
 * fields still exist on the form/API purely so Import Data's Excel
 * mapping keeps working unchanged.
 */
export default function NewIngredientModal({
  onClose,
  onSaved,
  ingredient,
}: NewIngredientModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(ingredient);
  const [form, setForm] = useState<NewIngredientForm>(
    ingredient ? ingredientToForm(ingredient) : EMPTY_FORM
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inventoryCategoryOptions, setInventoryCategoryOptions] = useState<InventoryCategory[]>([]);

  useEffect(() => {
    // Non-fatal on its own — Inventory Type/Category is optional here,
    // so a failure just leaves the dropdown empty instead of blocking
    // the whole form.
    fetchAllInventoryCategories()
      .then(setInventoryCategoryOptions)
      .catch(() => {});
  }, []);

  function updateField<K extends keyof NewIngredientForm>(
    key: K,
    value: NewIngredientForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /** Base Unit's dropdown sets BOTH weightPerPackUnit (the conversion
   * factor's own unit) AND satuan (the ingredient's real base unit,
   * used everywhere else — Actual Stock, Repacked Stock, Prep Log,
   * Product recipes) — the two are unified now rather than two
   * independently-settable fields that usually happened to match. */
  function updateBaseUnit(unit: string) {
    setForm((prev) => ({ ...prev, weightPerPackUnit: unit, satuan: unit }));
  }

  /** Trigger Level's unit toggle — clicking the unit label (not a
   * dropdown) switches which unit the number is expressed in,
   * converting the stored value using Weight per Pack as the ratio so
   * the real-world threshold quantity never silently changes just
   * because its display unit did. If no ratio is known yet, this can
   * only flip the label, not convert — same "can't convert without a
   * matching factor" limitation comparableLowStockThreshold already
   * has server-side. */
  function toggleThresholdUnit() {
    setForm((prev) => {
      const factor = Number(prev.weightPerPack) || 0;
      const current = Number(prev.lowStockThreshold) || 0;
      const nextUnit = prev.lowStockThresholdUnit === "BASE" ? "PURCHASE" : "BASE";

      if (!factor) {
        return { ...prev, lowStockThresholdUnit: nextUnit };
      }

      const nextValue =
        prev.lowStockThresholdUnit === "PURCHASE"
          ? current * factor // pack -> gram
          : current / factor; // gram -> pack

      return {
        ...prev,
        lowStockThresholdUnit: nextUnit,
        lowStockThreshold: String(Number(nextValue.toFixed(4))),
      };
    });
  }

  const totalValue = (Number(form.stockPlanned) || 0) * (Number(form.pricePerUnit) || 0);
  const thresholdUnitLabel =
    form.lowStockThresholdUnit === "BASE"
      ? form.weightPerPackUnit || "unit"
      : form.planningUnit || "unit";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.namaBahan || !form.weightPerPackUnit || !form.planningUnit || !form.stockPlanned) {
      setError("Item name, Base Unit, Purchase Unit, and Stock Planned are required.");
      return;
    }
    if (!form.weightPerPack) {
      setError("Base Unit needs an amount — how much Base Unit equals one Purchase Unit.");
      return;
    }
    if (!form.lowStockThreshold) {
      setError("Trigger level is required — it's different for every ingredient.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = isEditMode
        ? await updateIngredient(ingredient!.id, form)
        : await createIngredient(form);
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
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Stock" : "Add New Stock"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
          <Field label="Item Name" required>
            <input
              type="text"
              value={form.namaBahan}
              onChange={(e) => updateField("namaBahan", e.target.value)}
              placeholder="e.g. Colombian Single Origin"
              className="input"
            />
          </Field>

          <Field
            label="Inventory Type/Category"
            hint="From Master Data › Category List (Inventory Categories). Pick one — free typing isn't allowed here."
          >
            <Combobox
              options={inventoryCategoryOptions.map((c) => ({
                value: c.id,
                label: `${c.inventoryType}—${c.name}`,
              }))}
              value={form.inventoryCategoryId}
              onChange={(v) => updateField("inventoryCategoryId", v)}
              placeholder="Search inventory type or category…"
              emptyMessage="No category matches"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Base Unit"
              required
              hint="Used by Repacked Stock, Repacked Items, and Products — the fine-grained unit."
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.weightPerPack}
                  onChange={(e) => updateField("weightPerPack", e.target.value)}
                  placeholder="0.00"
                  className="input"
                />
                <UnitSelect
                  value={form.weightPerPackUnit}
                  onChange={updateBaseUnit}
                  builtInUnits={BASE_UNITS}
                  storageKey={CUSTOM_UNIT_KEYS.base}
                  usageField="satuan"
                  disabled={isEditMode}
                />
              </div>
              {isEditMode && (
                <p className="text-xs text-parang-subtle mt-1.5 px-1">
                  Base Unit cannot be changed once created to protect existing data.
                </p>
              )}
            </Field>

            <Field label="Purchase Unit" required hint="The unit this item is bought in.">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={1}
                  disabled
                  title="A Purchase Unit is always counted as 1 — pick which container it refers to on the right."
                  className="input bg-gray-50 text-parang-subtle"
                />
                <UnitSelect
                  value={form.planningUnit}
                  onChange={(unit) => updateField("planningUnit", unit)}
                  builtInUnits={PURCHASE_UNITS}
                  storageKey={CUSTOM_UNIT_KEYS.purchase}
                  usageField="planningUnit"
                  align="right"
                />
              </div>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Stock Planned"
              required
              hint="This month's target quantity, in Purchase Unit — not what's actually in stock yet."
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={form.stockPlanned}
                  onChange={(e) => updateField("stockPlanned", e.target.value)}
                  placeholder="0.00"
                  className="input"
                />
                <span className="input w-24 flex items-center justify-center bg-gray-50 text-parang-text font-medium">
                  {form.planningUnit || "unit"}
                </span>
              </div>
            </Field>

            <Field
              label="Trigger Level"
              required
              hint="Click the unit to switch between Base Unit and Purchase Unit."
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={form.lowStockThreshold}
                  onChange={(e) => updateField("lowStockThreshold", e.target.value)}
                  placeholder="0.00"
                  className="input"
                />
                <button
                  type="button"
                  onClick={toggleThresholdUnit}
                  title="Click to switch between Base Unit and Purchase Unit"
                  className="input w-24 flex items-center justify-center bg-gray-50 hover:bg-gray-100 text-parang-text font-medium cursor-pointer transition-colors"
                >
                  {thresholdUnitLabel}
                </button>
              </div>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Price per Unit (IDR)"
              hint={`Reference/budget price, per ${form.planningUnit || "Purchase Unit"} — for planning.`}
            >
              <CurrencyInput
                value={form.pricePerUnit}
                onChange={(raw) => updateField("pricePerUnit", raw)}
                placeholder="150.000"
              />
            </Field>
            <Field label="Total Value" hint="Stock Planned × Price per Unit">
              <input
                type="text"
                readOnly
                value={totalValue ? totalValue.toLocaleString("id-ID") : "0.00"}
                className="input bg-info-container text-parang-text"
              />
            </Field>
          </div>

          {isEditMode && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              This only edits the plan. Actual on-hand quantity and cost only change on
              the Stock Purchase page (New Purchase / Unplanned Purchase) or via
              "Adjust Stock" from that item's detail view. Supplier/Contact/Phone are
              managed from Master Data › Suppliers, not here.
            </p>
          )}

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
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
              {submitting ? "Saving..." : isEditMode ? "Save Changes" : "Save New Stock"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Unit dropdown that the user can extend — picking "+ Add new unit…"
 * swaps the list for a small text box in place; Enter or blur commits
 * it, Escape cancels. A committed unit is selected immediately and
 * remembered for future items via localStorage, so "sachet",
 * "jerrycan", "botol" etc. only ever have to be typed once. Any unit
 * already saved on the ingredient is always listed too, even if it
 * came from an import and was never added here.
 *
 * Not a native <select> (can't put a delete button inside an
 * <option>) — a custom listbox instead, so every unit the user added
 * themselves (never a built-in) gets its own trash icon. Deleting
 * checks `usageField` (satuan/planningUnit) against every ingredient
 * server-side first — mirrors deleteInventoryCategory/deletePrepCategory's
 * "block with a live count" pattern — since these are plain strings on
 * RawIngredient, not rows with a real FK to cascade-protect them.
 */
function UnitSelect({
  value,
  onChange,
  builtInUnits,
  storageKey,
  usageField,
  disabled,
  align = "left",
}: {
  value: string;
  onChange: (unit: string) => void;
  builtInUnits: string[];
  storageKey: string;
  usageField: "satuan" | "planningUnit";
  disabled?: boolean;
  /** The panel (w-44) is wider than its trigger (w-28) — left-anchored
   * it grows past the trigger's right edge, which is harmless for a
   * field with room to spare but runs the modal itself off its own
   * right edge for a field flush against it (Purchase Unit, the right
   * column of a 2-up grid). Anchor those right instead, so the panel
   * grows back over the trigger/number-input pair rather than off the
   * modal. */
  align?: "left" | "right";
}) {
  const [customUnits, setCustomUnits] = useState<string[]>(() => loadCustomUnits(storageKey));
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [deletingUnit, setDeletingUnit] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const options = [...builtInUnits, ...customUnits];
  if (value && !options.includes(value)) options.unshift(value);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
        setDraft("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function selectUnit(unit: string) {
    onChange(unit);
    setOpen(false);
  }

  function commit() {
    const unit = draft.trim();
    setAdding(false);
    setDraft("");
    if (!unit) return;
    // Case-insensitive check so typing "Pack" when "pack" already
    // exists selects the existing one instead of cluttering the list
    // with a near-duplicate.
    const existing = options.find((o) => o.toLowerCase() === unit.toLowerCase());
    if (existing) {
      selectUnit(existing);
      return;
    }
    const next = [...customUnits, unit];
    setCustomUnits(next);
    saveCustomUnits(storageKey, next);
    selectUnit(unit);
  }

  async function handleDelete(e: React.MouseEvent, unit: string) {
    e.stopPropagation();
    if (deletingUnit) return;
    if (!window.confirm(`Delete unit "${unit}" from this list?`)) return;

    setDeletingUnit(unit);
    try {
      const count = await fetchUnitUsageCount(usageField, unit);
      if (count > 0) {
        window.alert(
          `Can't delete "${unit}" — ${count} stock item${count === 1 ? "" : "s"} still use it. ` +
            `Change those items' unit first, then delete it here.`
        );
        return;
      }
      const next = customUnits.filter((u) => u !== unit);
      setCustomUnits(next);
      saveCustomUnits(storageKey, next);
      // The unit being deleted was only ever this dropdown's current
      // selection, not something else's — safe to clear.
      if (value === unit) onChange("");
    } catch {
      window.alert(`Couldn't check whether "${unit}" is still in use — try again.`);
    } finally {
      setDeletingUnit(null);
    }
  }

  return (
    <div className="relative w-28" ref={containerRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setAdding(false);
          setOpen((o) => !o);
        }}
        className={`input w-28 flex items-center justify-between gap-1 ${
          disabled ? "bg-gray-50 text-parang-subtle cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <span className={`truncate ${value ? "" : "text-parang-subtle"}`}>{value || "Select..."}</span>
        {!disabled && <ChevronDown className="w-3.5 h-3.5 text-parang-subtle shrink-0" />}
      </button>

      {open && !disabled && (
        <div
          className={`absolute z-20 mt-1 w-44 max-h-60 overflow-y-auto bg-white border border-parang-outline/40 rounded-md shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {adding ? (
            <input
              type="text"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                } else if (e.key === "Escape") {
                  setAdding(false);
                  setDraft("");
                }
              }}
              placeholder="New unit"
              title="Type a unit and press Enter — it'll be remembered for next time."
              className="input w-full border-0 rounded-none focus:ring-0"
            />
          ) : (
            <>
              <button
                type="button"
                onClick={() => selectUnit("")}
                className="w-full text-left px-3 py-2 text-sm text-parang-subtle hover:bg-gray-50 border-b border-parang-outline/20"
              >
                Select...
              </button>
              {options.map((unit) => {
                const isCustom = customUnits.includes(unit);
                return (
                  <div key={unit} className="flex items-center hover:bg-gray-50">
                    <button
                      type="button"
                      onClick={() => selectUnit(unit)}
                      className="flex-1 text-left px-3 py-2 text-sm text-parang-text truncate"
                    >
                      {unit}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => handleDelete(e, unit)}
                        disabled={deletingUnit === unit}
                        title={`Delete "${unit}"`}
                        className="mr-2 p-1 text-parang-subtle hover:text-status-low disabled:opacity-50 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="w-full text-left px-3 py-2 text-sm text-accent-primary hover:bg-gray-50 border-t border-parang-outline/30"
              >
                + Add new unit…
              </button>
            </>
          )}
        </div>
      )}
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
