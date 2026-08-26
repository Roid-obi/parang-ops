import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  EMPTY_REPACKED_ITEM_FORM,
  NewRepackedItemForm,
  RepackedItem,
} from "../../types/repackedItem";
import { RawIngredient } from "../../types/ingredient";
import { fetchAllIngredients } from "../../api/ingredients";
import { createRepackedItem, updateRepackedItem } from "../../api/repackedItems";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface NewRepackedItemModalProps {
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing row to switch the modal into edit mode. */
  repackedItem?: RepackedItem;
}

/**
 * Master Data › Repacked Items' own "Add Repacked Items" form — the
 * DEFINITION of a repack, not an actual repacking run (that's New
 * Packed Stock, on Inventory › Repacked Stock).
 *
 * Inventory Type and Category are shown but never editable and never
 * submitted: they belong to the chosen Source Stock Item and are read
 * live off it, so tagging a repack differently from the material it's
 * cut from is impossible by construction. Pack Size's unit is that
 * same item's Base Unit for the same reason — it's what Repacked Stock
 * later deducts from the source's Actual Stock.
 */
export default function NewRepackedItemModal({
  onClose,
  onSaved,
  repackedItem,
}: NewRepackedItemModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(repackedItem);
  const [ingredients, setIngredients] = useState<RawIngredient[]>([]);
  const [form, setForm] = useState<NewRepackedItemForm>(() =>
    repackedItem
      ? {
          name: repackedItem.name,
          sourceIngredientId: repackedItem.sourceIngredientId,
          packSize: String(repackedItem.packSize),
          status: repackedItem.status,
        }
      : EMPTY_REPACKED_ITEM_FORM
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAllIngredients()
      .then(setIngredients)
      .catch((err) => console.error("Failed to load stock list:", err));
  }, []);

  const source = useMemo(
    () => ingredients.find((i) => i.id === form.sourceIngredientId),
    [ingredients, form.sourceIngredientId]
  );

  function updateField<K extends keyof NewRepackedItemForm>(
    key: K,
    value: NewRepackedItemForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Repacked item name is required.");
      return;
    }
    if (!form.sourceIngredientId) {
      setError("Pick the source stock item this pack is cut from.");
      return;
    }
    if (!form.packSize || Number(form.packSize) <= 0) {
      setError("Pack size must be a number greater than 0.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isEditMode) {
        await updateRepackedItem(repackedItem!.id, form);
      } else {
        await createRepackedItem(form);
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
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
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

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <Field label="Repacked Item Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. Matcha Ice Pack"
              className="input"
            />
          </Field>

          <Field label="Source Stock Item" required hint="From Master Data › Stock List.">
            <Combobox
              options={ingredients.map((ing) => ({
                value: ing.id,
                label: ing.namaBahan,
                meta: `${ing.stok} ${ing.satuan} on hand`,
              }))}
              value={form.sourceIngredientId}
              onChange={(v) => updateField("sourceIngredientId", v)}
              placeholder="Search Stock List…"
              emptyMessage="No stock item matches"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Inventory Type" hint="From the source item — not editable here.">
              <input
                type="text"
                readOnly
                value={source?.inventoryCategory?.inventoryType || "None"}
                className="input bg-gray-50 text-parang-subtle"
              />
            </Field>
            <Field label="Category" hint="From the source item — not editable here.">
              <input
                type="text"
                readOnly
                value={source?.inventoryCategory?.name || "None"}
                className="input bg-gray-50 text-parang-subtle"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Pack Size"
              required
              hint={
                source
                  ? `In ${source.satuan} — the source item's Base Unit.`
                  : "Unit follows the source item's Base Unit."
              }
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.packSize}
                  onChange={(e) => updateField("packSize", e.target.value)}
                  placeholder="0.00"
                  className="input"
                />
                <span className="text-sm text-parang-subtle whitespace-nowrap shrink-0">
                  {source?.satuan || "—"}
                </span>
              </div>
            </Field>

            <Field label="Status">
              <div className="flex items-center gap-5 h-[42px]">
                {(["ACTIVE", "INACTIVE"] as const).map((value) => (
                  <label key={value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={form.status === value}
                      onChange={() => updateField("status", value)}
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
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
