import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import {
  emptyRepackedIngredientRow,
  emptyRepackedItemForm,
  NewRepackedItemForm,
  RepackedIngredientRow,
  RepackedItem,
} from "../../types/repackedItem";
import { RawIngredient } from "../../types/ingredient";
import { fetchAllIngredients } from "../../api/ingredients";
import { createRepackedItem, updateRepackedItem } from "../../api/repackedItems";
import { getAlternativeUnits, convertUnit } from "../../utils/unitConversion";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface NewRepackedItemModalProps {
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing row to switch the modal into edit mode. */
  repackedItem?: RepackedItem;
}

const normalizeUnit = (unit: string) => unit.trim().toLowerCase();

/** Common pack units offered in the Pack Size dropdown, alongside the
 * picked ingredients' own Base Units. */
const COMMON_PACK_UNITS = ["g", "kg", "ml", "L", "pcs", "pack"];

/** Distinct non-empty values, first spelling wins, case-insensitive. */
function distinct(values: (string | null | undefined)[]) {
  const seen = new Map<string, string>();
  for (const v of values) {
    if (v && !seen.has(normalizeUnit(v))) seen.set(normalizeUnit(v), v);
  }
  return [...seen.values()];
}

/**
 * Master Data › Repacked Items' own "Add Repacked Items" form — the
 * DEFINITION of a repack, not an actual repacking run (that's New
 * Packed Stock, on Inventory › Repacked Stock).
 *
 * A pack is made of one or more Stock List items ("Add Another
 * Ingredient" — e.g. Arabica Bean 100 g + Indonesia Bean 100 g = Mix
 * Bean), each in its own Base Unit, so a blend can mix g and mL. With
 * one ingredient Pack Size is automatic (its amount, in its Base Unit);
 * with more it's entered by hand, together with its unit.
 *
 * Inventory Type and Category are shown but never editable and never
 * submitted: they're the combination of every picked source's own,
 * read live off them.
 */
export default function NewRepackedItemModal({
  onClose,
  onSaved,
  repackedItem,
}: NewRepackedItemModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(repackedItem);
  const [stockItems, setStockItems] = useState<RawIngredient[]>([]);
  const [form, setForm] = useState<NewRepackedItemForm>(() =>
    repackedItem
      ? {
          name: repackedItem.name,
          ingredients: repackedItem.ingredients.map((line) => ({
            ...emptyRepackedIngredientRow(),
            rawIngredientId: line.rawIngredientId,
            quantity: String(line.quantity),
            inputUnit: line.unit,
          })),
          packSize: String(repackedItem.packSize),
          packUnit: repackedItem.packUnit,
          status: repackedItem.status,
        }
      : emptyRepackedItemForm()
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAllIngredients()
      .then(setStockItems)
      .catch((err) => console.error("Failed to load stock list:", err));
  }, []);

  const stockById = useMemo(() => new Map(stockItems.map((i) => [i.id, i])), [stockItems]);

  /** Each row resolved against the Stock List: the picked item, the
   * unit it's being typed in, and its quantity in the Base Unit. */
  const rows = form.ingredients.map((row) => {
    const item = stockById.get(row.rawIngredientId);
    const unitOptions = item ? [item.satuan, ...getAlternativeUnits(item.satuan)] : [];
    const inputUnit = item && unitOptions.includes(row.inputUnit) ? row.inputUnit : item?.satuan ?? "";
    let baseQuantity = Number(row.quantity) || 0;
    if (item && inputUnit !== item.satuan) {
      const converted = convertUnit(baseQuantity, inputUnit, item.satuan);
      if (converted !== null) baseQuantity = converted;
    }
    return { row, item, unitOptions, inputUnit, baseQuantity };
  });

  const picked = rows.filter((r) => r.item);
  // Combined across every picked source — a blend of a Raw Material
  // and a Non-Raw Material shows both.
  const inventoryTypes = distinct(picked.map((r) => r.item?.inventoryCategory?.inventoryType));
  const categories = distinct(picked.map((r) => r.item?.inventoryCategory?.name));

  // "100 g + 50 ml" — the ingredients totalled per unit, as a guide
  // for the hand-entered Pack Size.
  const totalsByUnit = new Map<string, { unit: string; total: number }>();
  for (const r of picked) {
    if (r.baseQuantity <= 0) continue;
    const unit = r.item!.satuan;
    const entry = totalsByUnit.get(normalizeUnit(unit)) ?? { unit, total: 0 };
    entry.total += r.baseQuantity;
    totalsByUnit.set(normalizeUnit(unit), entry);
  }
  const ingredientTotals = [...totalsByUnit.values()]
    .map((t) => `${Number(t.total.toFixed(4))} ${t.unit}`)
    .join(" + ");

  // One ingredient: Pack Size is simply its amount, in its Base Unit —
  // automatic, as it always was. A blend: entered by hand, since its
  // ingredients may be in different units. Counted off the rows' own
  // picks (not the async-loaded Stock List) so an existing blend opens
  // straight into manual mode.
  const isManualPackSize = form.ingredients.filter((r) => r.rawIngredientId).length > 1;
  const single = picked[0];

  // Until the user types their own, a blend's Pack Size suggests the
  // ingredients' total when they all share a unit (100 g + 100 g →
  // 200 g); mixed units (g + ml) leave it blank to fill in.
  const [packSizeEdited, setPackSizeEdited] = useState(() => Boolean(repackedItem?.isBlend));
  const onlyTotal = totalsByUnit.size === 1 ? [...totalsByUnit.values()][0] : null;
  const effectivePackSize = packSizeEdited
    ? form.packSize
    : onlyTotal
      ? String(Number(onlyTotal.total.toFixed(4)))
      : "";

  const packUnitOptions = distinct([
    form.packUnit,
    ...picked.map((r) => r.item?.satuan),
    ...COMMON_PACK_UNITS,
  ]);

  // Dropping back to one ingredient discards the hand-entered size.
  useEffect(() => {
    if (!isManualPackSize) {
      setPackSizeEdited(false);
      setForm((prev) => ({ ...prev, packSize: "", packUnit: "" }));
    }
  }, [isManualPackSize]);

  // Default a blend's pack unit to the first picked ingredient's Base
  // Unit, until the user chooses one.
  const firstPickedUnit = picked[0]?.item?.satuan;
  useEffect(() => {
    if (isManualPackSize && !form.packUnit && firstPickedUnit) {
      setForm((prev) => ({ ...prev, packUnit: firstPickedUnit }));
    }
  }, [isManualPackSize, form.packUnit, firstPickedUnit]);

  function updateRow(rowId: string, patch: Partial<RepackedIngredientRow>) {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)),
    }));
  }

  function addRow() {
    setForm((prev) => ({ ...prev, ingredients: [...prev.ingredients, emptyRepackedIngredientRow()] }));
  }

  function removeRow(rowId: string) {
    setForm((prev) => ({
      ...prev,
      ingredients:
        prev.ingredients.length > 1
          ? prev.ingredients.filter((r) => r.rowId !== rowId)
          : [emptyRepackedIngredientRow()],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Repacked item name is required.");
      return;
    }
    const filled = rows.filter((r) => r.row.rawIngredientId);
    if (!filled.length) {
      setError("Pick at least one source stock item this pack is made from.");
      return;
    }
    if (filled.some((r) => r.baseQuantity <= 0)) {
      setError("Every ingredient needs a quantity greater than 0.");
      return;
    }
    if (isManualPackSize) {
      if (!effectivePackSize || Number(effectivePackSize) <= 0) {
        setError("A blend needs its Pack Size filled in — a number greater than 0.");
        return;
      }
      if (!form.packUnit.trim()) {
        setError("Pick the unit Pack Size is measured in.");
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: form.name,
        status: form.status,
        // A single ingredient's pack size is its own amount — the
        // server derives the same, this is just for a consistent body.
        packSize: isManualPackSize ? Number(effectivePackSize) : filled[0].baseQuantity,
        packUnit: isManualPackSize ? form.packUnit.trim() : filled[0].item?.satuan ?? "",
        ingredients: filled.map((r) => ({
          rawIngredientId: r.row.rawIngredientId,
          quantity: r.baseQuantity,
        })),
      };

      if (isEditMode) {
        await updateRepackedItem(repackedItem!.id, payload);
      } else {
        await createRepackedItem(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Repacked Item" : "Add Repacked Items"}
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
          <Field label="Repacked Item Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Matcha Ice Pack, Mix Bean"
              className="input"
            />
          </Field>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="block text-sm font-medium text-parang-text">
                Source Stock Items<span className="text-status-low"> *</span>
              </span>
              <span className="text-xs text-parang-subtle">Amount per pack</span>
            </div>

            <div className="space-y-2">
              {rows.map(({ row, item, unitOptions, inputUnit, baseQuantity }) => {
                const takenIds = form.ingredients
                  .filter((r) => r.rowId !== row.rowId)
                  .map((r) => r.rawIngredientId);
                const options = stockItems
                  .filter((it) => it.id === row.rawIngredientId || !takenIds.includes(it.id))
                  .map((it) => ({
                    value: it.id,
                    label: it.namaBahan,
                    meta: `${it.stok} ${it.satuan} on hand`,
                  }));

                return (
                  <div key={row.rowId} className="grid items-start grid-cols-12 gap-2">
                    <div className="col-span-7">
                      <Combobox
                        options={options}
                        value={row.rawIngredientId}
                        onChange={(v) => updateRow(row.rowId, { rawIngredientId: v, inputUnit: "" })}
                        placeholder="Search Stock List…"
                        emptyMessage="No stock item matches"
                      />
                    </div>
                    <div className="col-span-4">
                      <div className="relative">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={row.quantity}
                          onChange={(e) => updateRow(row.rowId, { quantity: e.target.value })}
                          placeholder="0.00"
                          aria-label="Quantity per pack"
                          className="pr-16 font-mono text-right input"
                        />
                        <div className="absolute right-0 top-0 bottom-0 flex items-center pr-1.5">
                          {unitOptions.length > 1 ? (
                            <select
                              value={inputUnit}
                              onChange={(e) => updateRow(row.rowId, { inputUnit: e.target.value })}
                              className="input h-8 py-0 pl-1.5 pr-6 text-xs text-parang-text font-mono border-0 focus:ring-0 bg-transparent"
                            >
                              {unitOptions.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="pr-1 text-xs font-medium pointer-events-none text-parang-subtle">
                              {item?.satuan || "—"}
                            </span>
                          )}
                        </div>
                      </div>
                      {item && inputUnit !== item.satuan && baseQuantity > 0 && (
                        <p className="px-1 mt-1 font-mono text-xs text-parang-subtle">
                          = {baseQuantity} {item.satuan}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-center col-span-1 pt-1">
                      <button
                        type="button"
                        onClick={() => removeRow(row.rowId)}
                        disabled={form.ingredients.length === 1 && !row.rawIngredientId}
                        className="text-status-error hover:bg-status-lowBg rounded-md p-1.5 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                        aria-label="Remove ingredient"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={addRow}
              className="flex items-center gap-2 mt-3 text-sm font-semibold text-accent-primary hover:underline"
            >
              <Plus className="w-4 h-4" />
              Add Another Ingredient
            </button>
            <span className="block mt-1 text-xs text-parang-subtle">
              From Master Data › Stock List. Add more than one to blend them into a single pack —
              each in its own unit.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Inventory Type" hint="From the source items — not editable here.">
              <input
                type="text"
                readOnly
                value={inventoryTypes.join(" + ") || "None"}
                title={inventoryTypes.join(" + ")}
                className="input bg-gray-50 text-parang-subtle"
              />
            </Field>
            <Field label="Category" hint="From the source items — not editable here.">
              <input
                type="text"
                readOnly
                value={categories.join(" + ") || "None"}
                title={categories.join(" + ")}
                className="input bg-gray-50 text-parang-subtle"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isManualPackSize ? (
              <Field
                label="Pack Size"
                required
                hint={
                  ingredientTotals
                    ? `Ingredients total: ${ingredientTotals}.`
                    : "The size of one finished pack."
                }
              >
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={effectivePackSize}
                    onChange={(e) => {
                      setPackSizeEdited(true);
                      setForm((prev) => ({ ...prev, packSize: e.target.value }));
                    }}
                    placeholder="0.00"
                    className="pr-20 font-mono input"
                  />
                  <div className="absolute right-0 top-0 bottom-0 flex items-center pr-1.5">
                    <select
                      value={form.packUnit}
                      onChange={(e) => setForm((prev) => ({ ...prev, packUnit: e.target.value }))}
                      aria-label="Pack unit"
                      className="input h-8 py-0 pl-1.5 pr-6 text-xs text-parang-text font-mono border-0 focus:ring-0 bg-transparent"
                    >
                      {!form.packUnit && <option value="">unit</option>}
                      {packUnitOptions.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </Field>
            ) : (
              <Field label="Pack Size" hint="Follows the ingredient amount above.">
                <input
                  type="text"
                  readOnly
                  value={
                    single && single.baseQuantity > 0
                      ? `${Number(single.baseQuantity.toFixed(4))} ${single.item!.satuan}`
                      : "—"
                  }
                  className="font-mono input bg-gray-50 text-parang-subtle"
                />
              </Field>
            )}

            <Field label="Status">
              <div className="flex items-center gap-5 h-[42px]">
                {(["ACTIVE", "INACTIVE"] as const).map((value) => (
                  <label key={value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={form.status === value}
                      onChange={() => setForm((prev) => ({ ...prev, status: value }))}
                      className="w-4 h-4 accent-accent-primary"
                    />
                    <span className="text-sm text-parang-text">
                      {value === "ACTIVE" ? "Active" : "Inactive"}
                    </span>
                  </label>
                ))}
              </div>
            </Field>
          </div>

          {error && (
            <p className="px-3 py-2 text-sm rounded-md text-status-low bg-status-lowBg">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium border rounded-md border-parang-outline text-parang-text hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white rounded-md bg-accent-primary hover:bg-accent-primaryDeep disabled:opacity-50"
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
      <span className="block text-sm font-medium text-parang-text mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block mt-1 text-xs text-parang-subtle">{hint}</span>}
    </label>
  );
}
