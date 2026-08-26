import { useEffect, useMemo, useState } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { EMPTY_PREP_ITEM_FORM, NewPrepItemForm, PrepItem } from "../../types/prepItem";
import { CategoryStatus, PrepCategory } from "../../types/category";
import { RepackedItem } from "../../types/repackedItem";
import { fetchActivePrepCategories, createPrepItem, updatePrepItem } from "../../api/prep";
import { fetchAllRepackedItems } from "../../api/repackedItems";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface NewPrepItemModalProps {
  onClose: () => void;
  onSaved: () => void;
  prepItem?: PrepItem;
}

/**
 * Master Data › Prep Items' "Add Prep Items" form — the RECIPE for a
 * prep batch, not an actual batch (that's Preparation Log).
 *
 * Output Qty is read-only and recomputed live as ingredients are
 * added: it's the sum of each chosen Repacked Item's own pack size,
 * with the unit following the first ingredient. The server derives the
 * same total on read, so nothing here is ever posted.
 */
export default function NewPrepItemModal({ onClose, onSaved, prepItem }: NewPrepItemModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(prepItem);
  const [categories, setCategories] = useState<PrepCategory[]>([]);
  const [repackedItems, setRepackedItems] = useState<RepackedItem[]>([]);
  const [form, setForm] = useState<NewPrepItemForm>(() =>
    prepItem
      ? {
          prepCategoryId: prepItem.prepCategoryId,
          name: prepItem.name,
          repackedItemIds: prepItem.ingredients.map((i) => i.id),
          status: prepItem.status,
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
  }, []);

  const byId = useMemo(() => new Map(repackedItems.map((i) => [i.id, i])), [repackedItems]);
  const chosen = form.repackedItemIds.map((id) => byId.get(id)).filter(Boolean) as RepackedItem[];
  const outputQty = chosen.reduce((sum, i) => sum + i.packSize, 0);
  const baseUnit = chosen[0]?.baseUnit ?? "";
  const mixedUnits = new Set(chosen.map((i) => i.baseUnit)).size > 1;

  function setIngredient(index: number, id: string) {
    setForm((prev) => ({
      ...prev,
      repackedItemIds: prev.repackedItemIds.map((v, i) => (i === index ? id : v)),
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
    const picked = form.repackedItemIds.filter(Boolean);
    if (picked.length === 0) {
      setError("Pick at least one source repacked item.");
      return;
    }
    if (new Set(picked).size !== picked.length) {
      setError("The same repacked item can't be added twice.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isEditMode) {
        await updatePrepItem(prepItem!.id, form);
      } else {
        await createPrepItem(form);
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
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Prep Item" : "Add Prep Items"}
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
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              No active prep categories yet — add one on Category List › Prep Categories first.
            </p>
          )}

          <Field label="Prep Item Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Sandikala Base"
              className="input"
            />
          </Field>

          <div>
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Source Repacked Item<span className="text-status-low"> *</span>
            </span>
            <div className="space-y-2">
              {form.repackedItemIds.map((id, index) => {
                const picked = byId.get(id);
                return (
                  <div key={index} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <Combobox
                        // Options exclude anything already picked on
                        // another row — a prep item can't list the same
                        // repacked item twice.
                        options={repackedItems
                          .filter((it) => it.id === id || !form.repackedItemIds.includes(it.id))
                          .map((it) => ({
                            value: it.id,
                            label: it.name,
                            meta: `${it.packSize} ${it.baseUnit}`,
                          }))}
                        value={id}
                        onChange={(v) => setIngredient(index, v)}
                        placeholder="Search repacked items…"
                        emptyMessage="No repacked item matches"
                      />
                    </div>
                    <span className="w-24 shrink-0 text-xs font-mono text-parang-subtle text-right">
                      {picked ? `${picked.packSize} ${picked.baseUnit}` : "—"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          repackedItemIds:
                            p.repackedItemIds.length > 1
                              ? p.repackedItemIds.filter((_, i) => i !== index)
                              : [""],
                        }))
                      }
                      className="text-status-error hover:bg-status-lowBg rounded-md p-2 shrink-0"
                      aria-label="Remove ingredient"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, repackedItemIds: [...p.repackedItemIds, ""] }))}
              className="flex items-center gap-2 text-sm font-semibold text-parang-text mt-3 mx-auto hover:underline"
            >
              <Plus className="w-4 h-4" />
              Add Another Item
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Output Qty" hint="Auto — total of the ingredients above.">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={outputQty ? outputQty.toLocaleString("id-ID") : "0.00"}
                  className="input bg-info-container text-parang-text font-mono"
                />
                <span className="text-sm text-parang-subtle whitespace-nowrap shrink-0">
                  {baseUnit || "—"}
                </span>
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

          {mixedUnits && (
            <p className="text-xs text-status-low bg-status-lowBg rounded-md px-3 py-2">
              These ingredients use different base units — the total is a plain sum shown in{" "}
              {baseUnit}, not a real unit conversion.
            </p>
          )}

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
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
