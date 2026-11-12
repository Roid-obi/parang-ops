import { useEffect, useMemo, useState } from "react";
import { X, Plus, Trash2, Layers, Package, ChefHat } from "lucide-react";
import {
  EMPTY_PREP_ITEM_FORM,
  NewPrepItemForm,
  NewPrepItemIngredientRow,
  PrepIngredientSourceType,
  PrepItem,
  emptyPrepIngredientRow,
  nextPrepItemRowId,
} from "../../types/prepItem";
import { CategoryStatus, PrepCategory } from "../../types/category";
import { RepackedItem } from "../../types/repackedItem";
import { RawIngredient } from "../../types/ingredient";
import { fetchActivePrepCategories, fetchAllPrepItems, createPrepItem, updatePrepItem } from "../../api/prep";
import { fetchAllRepackedItems } from "../../api/repackedItems";
import { fetchAllIngredients } from "../../api/ingredients";
import { getAlternativeUnits, convertUnit } from "../../utils/unitConversion";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface NewPrepItemModalProps {
  onClose: () => void;
  onSaved: () => void;
  prepItem?: PrepItem;
}

/**
 * Master Data › Prep Items' "Add / Edit Prep Items" form — the RECIPE for a
 * prep batch, allowing ingredients to be sourced from either Repacked Items
 * or Stock List directly.
 */
export default function NewPrepItemModal({ onClose, onSaved, prepItem }: NewPrepItemModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(prepItem);
  const [categories, setCategories] = useState<PrepCategory[]>([]);
  const [repackedItems, setRepackedItems] = useState<RepackedItem[]>([]);
  const [rawIngredients, setRawIngredients] = useState<RawIngredient[]>([]);
  const [prepItems, setPrepItems] = useState<PrepItem[]>([]);
  const [form, setForm] = useState<NewPrepItemForm>(() =>
    prepItem
      ? {
          prepCategoryId: prepItem.prepCategoryId,
          name: prepItem.name,
          ingredients: prepItem.ingredients.map((i) => ({
            rowId: nextPrepItemRowId(),
            sourceType: i.sourceType ?? "REPACKED",
            itemId:
              (i.sourceType === "RAW"
                ? i.rawIngredientId
                : i.sourceType === "PREP"
                ? i.sourcePrepItemId
                : i.repackedItemId) ?? "",
            quantity: String(
              i.sourceType === "RAW" || i.sourceType === "PREP" ? i.qty : i.packCount ?? 1
            ),
            inputUnit:
              i.sourceType === "RAW" || i.sourceType === "PREP" ? (i as any).unit : "pack",
          })),
          status: prepItem.status,
          outputQty: String(prepItem.outputQty ?? 1),
          outputUnit: prepItem.baseUnit ?? "ml",
        }
      : EMPTY_PREP_ITEM_FORM
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchActivePrepCategories()
      .then(setCategories)
      .catch((err) => console.error("Failed to load prep categories:", err));
    fetchAllRepackedItems()
      .then((items) => setRepackedItems(items.filter((i) => i.status === "ACTIVE")))
      .catch((err) => console.error("Failed to load repacked items:", err));
    fetchAllIngredients()
      .then(setRawIngredients)
      .catch((err) => console.error("Failed to load stock list items:", err));
    // Active ones to pick from, plus any inactive one this recipe already
    // uses — otherwise that row would render blank and lose its unit.
    const usedPrepIds = new Set(
      prepItem?.ingredients.filter((i) => i.sourceType === "PREP").map((i) => i.sourcePrepItemId) ?? []
    );
    fetchAllPrepItems("")
      .then((items) =>
        setPrepItems(
          items.filter(
            (i) => i.id !== prepItem?.id && (i.status === "ACTIVE" || usedPrepIds.has(i.id))
          )
        )
      )
      .catch((err) => console.error("Failed to load prep items:", err));
  }, []);

  const repackedById = useMemo(
    () => new Map(repackedItems.map((i) => [i.id, i])),
    [repackedItems]
  );
  const rawById = useMemo(
    () => new Map(rawIngredients.map((i) => [i.id, i])),
    [rawIngredients]
  );
  const prepById = useMemo(
    () => new Map(prepItems.map((i) => [i.id, i])),
    [prepItems]
  );


  function updateRow(rowId: string, patch: Partial<NewPrepItemIngredientRow>) {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)),
    }));
  }

  function addRow() {
    setForm((prev) => ({
      ...prev,
      ingredients: [...prev.ingredients, emptyPrepIngredientRow("REPACKED")],
    }));
  }

  function removeRow(rowId: string) {
    setForm((prev) => ({
      ...prev,
      ingredients:
        prev.ingredients.length > 1
          ? prev.ingredients.filter((r) => r.rowId !== rowId)
          : [emptyPrepIngredientRow("REPACKED")],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.prepCategoryId) {
      setError("Prep category is required.");
      return;
    }
    if (!form.name.trim()) {
      setError("Prep item name is required.");
      return;
    }
    const picked = form.ingredients.filter((i) => Boolean(i.itemId.trim()));
    if (picked.length === 0) {
      setError("Pick at least one source ingredient.");
      return;
    }

    for (const ing of picked) {
      const q = parseFloat(ing.quantity);
      if (isNaN(q) || q <= 0) {
        setError("Quantity for each ingredient must be greater than 0.");
        return;
      }
    }

    const outQ = parseFloat(form.outputQty);
    if (isNaN(outQ) || outQ <= 0) {
      setError("Output Qty must be a positive number.");
      return;
    }
    if (!form.outputUnit.trim()) {
      setError("Output Unit is required.");
      return;
    }

    // Check duplicates by sourceType + itemId
    const keys = picked.map((i) => `${i.sourceType}:${i.itemId}`);
    if (new Set(keys).size !== keys.length) {
      setError("The same ingredient cannot be added more than once.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // Convert quantities before saving
      const payload = {
        ...form,
        ingredients: picked.map((r) => {
          let baseUnit = "";
          if (r.sourceType === "RAW") baseUnit = rawById.get(r.itemId)?.satuan ?? "";
          else if (r.sourceType === "PREP") baseUnit = prepById.get(r.itemId)?.baseUnit ?? "";
          else baseUnit = "pack";

          let finalQuantity = Number(r.quantity);
          if (r.inputUnit && r.inputUnit !== baseUnit) {
            const converted = convertUnit(finalQuantity, r.inputUnit, baseUnit);
            if (converted !== null) finalQuantity = converted;
          }
          return { ...r, quantity: String(finalQuantity) };
        }),
      };

      if (isEditMode) {
        await updatePrepItem(prepItem!.id, payload);
      } else {
        await createPrepItem(payload);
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
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-parang-divider">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">
              {isEditMode ? "Edit Prep Item" : "Add Prep Items"}
            </h2>
            <p className="text-xs text-parang-subtle">
              Define recipes using Repacked Items, stock list raw ingredients, or other Prep Items.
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
          <Field label="Prep Category" required hint="From Master Data › Category List › Prep Categories.">
            <Combobox
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              value={form.prepCategoryId}
              onChange={(v) => setForm((p) => ({ ...p, prepCategoryId: v }))}
              placeholder="Search prep categories…"
              emptyMessage="No prep category matches"
            />
          </Field>

          {categories.length === 0 && (
            <p className="px-3 py-2 text-xs rounded-md text-parang-subtle bg-info-container">
              No active prep categories yet — add one on Category List › Prep Categories first.
            </p>
          )}

          <Field label="Prep Item Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Chocolate Mix Base, Sandikala Base"
              className="input"
            />
          </Field>

          {/* Multi-Sourcing Recipe Ingredients */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="block text-sm font-medium text-parang-text">
                Recipe Ingredients<span className="text-status-low"> *</span>
              </span>
              <span className="text-xs text-parang-subtle">
                Choose source: Repacked, Stock List, or Prep Item
              </span>
            </div>

            <div className="space-y-3">
              {form.ingredients.map((row, index) => {
                const isRaw = row.sourceType === "RAW";
                const isPrep = row.sourceType === "PREP";
                const pickedRepacked = isRaw || isPrep ? undefined : repackedById.get(row.itemId);
                const pickedRaw = isRaw ? rawById.get(row.itemId) : undefined;
                const pickedPrep = isPrep ? prepById.get(row.itemId) : undefined;
                const unitLabel = isRaw
                  ? pickedRaw?.satuan || "unit"
                  : isPrep
                  ? pickedPrep?.baseUnit || "unit"
                  : pickedRepacked?.baseUnit || "unit";

                // Filter options to avoid duplicate selections on other rows
                const currentSameSourceIds = form.ingredients
                  .filter((r) => r.rowId !== row.rowId && r.sourceType === row.sourceType)
                  .map((r) => r.itemId);

                const repackedOptions = repackedItems
                  .filter((it) => it.id === row.itemId || !currentSameSourceIds.includes(it.id))
                  .map((it) => ({
                    value: it.id,
                    label: it.name,
                    meta: `${it.packSize} ${it.baseUnit}/pack`,
                  }));

                const rawOptions = rawIngredients
                  .filter((it) => it.id === row.itemId || !currentSameSourceIds.includes(it.id))
                  .map((it) => ({
                    value: it.id,
                    label: it.namaBahan,
                    meta: `Stock: ${it.stok} ${it.satuan}`,
                  }));

                const prepOptions = prepItems
                  .filter((it) => it.id === row.itemId || !currentSameSourceIds.includes(it.id))
                  .map((it) => ({
                    value: it.id,
                    label: it.name,
                    meta: `Yield: ${it.outputQty} ${it.baseUnit || "unit"}`,
                  }));

                const currentBaseUnit = isRaw ? pickedRaw?.satuan : isPrep ? pickedPrep?.baseUnit : undefined;

                // Default input unit if unset
                if (
                  currentBaseUnit &&
                  (!row.inputUnit ||
                    (row.inputUnit !== currentBaseUnit &&
                      !getAlternativeUnits(currentBaseUnit).includes(row.inputUnit)))
                ) {
                  row.inputUnit = currentBaseUnit;
                }

                const alternativeUnits = currentBaseUnit
                  ? [currentBaseUnit, ...getAlternativeUnits(currentBaseUnit)]
                  : [];

                let baseQuantity = Number(row.quantity) || 0;
                if (currentBaseUnit && row.inputUnit && row.inputUnit !== currentBaseUnit) {
                  const converted = convertUnit(baseQuantity, row.inputUnit, currentBaseUnit);
                  if (converted !== null) baseQuantity = converted;
                }

                return (
                  <div
                    key={row.rowId}
                    className="p-3 rounded-lg border border-parang-divider bg-gray-50/50 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {/* Source Type Toggle */}
                      <div className="inline-flex rounded-md p-0.5 bg-gray-200/80">
                        <button
                          type="button"
                          onClick={() => updateRow(row.rowId, { sourceType: "REPACKED", itemId: "", quantity: "1" })}
                          className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            row.sourceType === "REPACKED"
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <Package className="w-3.5 h-3.5 text-accent-primary" />
                          Repacked
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRow(row.rowId, { sourceType: "RAW", itemId: "", quantity: "100" })}
                          className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            row.sourceType === "RAW"
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 text-amber-600" />
                          Stock List
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRow(row.rowId, { sourceType: "PREP", itemId: "", quantity: "100" })}
                          className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            row.sourceType === "PREP"
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <ChefHat className="w-3.5 h-3.5 text-purple-600" />
                          Prep Item
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeRow(row.rowId)}
                        className="text-status-error hover:bg-status-lowBg rounded-md p-1.5 shrink-0 transition-colors"
                        aria-label="Remove ingredient"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      {/* Item Selector */}
                      <div className="sm:col-span-8">
                        <Combobox
                          options={isRaw ? rawOptions : isPrep ? prepOptions : repackedOptions}
                          value={row.itemId}
                          onChange={(v) => updateRow(row.rowId, { itemId: v })}
                          placeholder={
                            isRaw
                              ? "Search raw item from stock list…"
                              : isPrep
                              ? "Search prep item…"
                              : "Search repacked item…"
                          }
                          emptyMessage={
                            isRaw
                              ? "No stock list item matches"
                              : isPrep
                              ? "No prep item matches"
                              : "No repacked item matches"
                          }
                        />
                      </div>

                      {/* Quantity Input */}
                      <div className="sm:col-span-4 flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={row.quantity}
                            onChange={(e) => updateRow(row.rowId, { quantity: e.target.value })}
                            placeholder="Qty"
                            className="pr-20 font-mono text-right input"
                          />
                          <div className="absolute right-0 top-0 bottom-0 flex items-center pr-1.5">
                            {(isRaw || isPrep) && alternativeUnits.length > 1 ? (
                              <select
                                value={row.inputUnit || unitLabel}
                                onChange={(e) => updateRow(row.rowId, { inputUnit: e.target.value })}
                                className="input h-8 py-0 pl-1.5 pr-6 text-xs text-parang-text font-mono border-0 focus:ring-0 bg-transparent"
                              >
                                {alternativeUnits.map((u) => (
                                  <option key={u} value={u}>{u}</option>
                                ))}
                              </select>
                            ) : (
                              <span className="pr-1 text-xs font-medium pointer-events-none text-parang-subtle">
                                {isRaw || isPrep ? unitLabel : "pack"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Calculated Line Info */}
                    {row.itemId && (
                      <div className="flex items-center justify-between px-1 pt-1 text-xs border-t text-parang-subtle border-gray-200/60">
                        <span>
                          {isRaw ? (
                            <>Direct from Stock List: <strong>{baseQuantity} {unitLabel}</strong></>
                          ) : isPrep ? (
                            <>From Prep Items: <strong>{baseQuantity} {unitLabel}</strong></>
                          ) : (
                            <>
                              {pickedRepacked ? (
                                <>
                                  {row.quantity || 0} pack × {pickedRepacked.packSize} {pickedRepacked.baseUnit} ={" "}
                                  <strong>{((parseFloat(row.quantity) || 0) * pickedRepacked.packSize).toLocaleString("id-ID")} {pickedRepacked.baseUnit}</strong>
                                </>
                              ) : null}
                            </>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={addRow}
              className="flex items-center gap-2 mx-auto mt-3 text-sm font-semibold text-accent-primary hover:underline"
            >
              <Plus className="w-4 h-4" />
              Add Another Ingredient
            </button>
          </div>

          {/* Output Total & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <Field
              label="Output Qty & Unit"
              hint={
                isEditMode
                  ? "Final yield of this recipe batch. The unit can't change while there's stock or other recipes/products use it."
                  : "Final yield of this recipe batch."
              }
              required
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={form.outputQty}
                  onChange={(e) => setForm((p) => ({ ...p, outputQty: e.target.value }))}
                  placeholder="e.g. 1.5"
                  className="flex-1 font-mono input"
                />
                <select
                  value={form.outputUnit}
                  onChange={(e) => setForm((p) => ({ ...p, outputUnit: e.target.value }))}
                  className="font-mono input w-28 shrink-0"
                >
                  <option value="ml">ml</option>
                  <option value="L">L (Liter)</option>
                  <option value="gram">gram</option>
                  <option value="kg">kg</option>
                  <option value="pack">pack</option>
                  <option value="pcs">pcs</option>
                  <option value="botol">botol</option>
                  <option value="porsi">porsi</option>
                  <option value="cup">cup</option>
                </select>
              </div>
            </Field>

            <Field label="Status">
              <div className="flex items-center gap-5 h-[42px]">
                {(["ACTIVE", "INACTIVE"] as CategoryStatus[]).map((value) => (
                  <label key={value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={form.status === value}
                      onChange={() => setForm((p) => ({ ...p, status: value }))}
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

          <div className="flex justify-end gap-3 pt-3 border-t border-parang-divider">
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
              className="px-5 py-2 text-sm font-medium text-white transition-colors rounded-md shadow-sm bg-accent-primary hover:bg-accent-primaryDeep disabled:opacity-50"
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
