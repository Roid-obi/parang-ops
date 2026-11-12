import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  CategoryStatus,
  CATEGORY_STATUS_LABELS,
  EMPTY_CATEGORY_FORM,
  InventoryCategory,
  NewCategoryForm,
  PrepCategory,
  ProductCategory,
} from "../types/category";
import {
  createInventoryCategory,
  createProductCategory,
  fetchInventoryCategoryTypes,
  updateInventoryCategory,
  updateProductCategory,
} from "../api/categories";
import { createPrepCategory, updatePrepCategory } from "../api/prep";
import Combobox from "./Combobox";
import useLockBodyScroll from "./useLockBodyScroll";

/** Which Category List tab this modal is serving. "prep" behaves
 * exactly like "product" (no Inventory Type dimension), it just writes
 * to a different resource. */
export type CategoryKind = "inventory" | "product" | "prep";

type AnyCategory = InventoryCategory | ProductCategory | PrepCategory;

interface NewCategoryModalProps {
  /** Which tab this modal was opened from — "inventory" shows the
   * Inventory Type field (per the reference modal), "product"/"prep"
   * omit it entirely (neither has an Inventory Type dimension). */
  kind: CategoryKind;
  category?: AnyCategory;
  onClose: () => void;
  onSaved: () => void;
}

function toForm(kind: CategoryKind, category?: AnyCategory): NewCategoryForm {
  if (!category) return EMPTY_CATEGORY_FORM;
  return {
    inventoryType: kind === "inventory" ? (category as InventoryCategory).inventoryType : "",
    name: category.name,
    description: category.description ?? "",
    status: category.status,
  };
}

/**
 * "Add New Category" / "Edit Category" modal — one component for both
 * Category List tabs, per the reference screenshot (only the
 * Inventory Type field differs between the two). Validation mirrors
 * the spec: Inventory Type required (inventory only), Category Name
 * required for both, Description optional, Status defaults to Active.
 * Duplicate-name checking happens server-side (scoped to Inventory
 * Type for Inventory Categories, global for Product Categories) —
 * this modal just surfaces whatever message comes back.
 */
export default function NewCategoryModal({ kind, category, onClose, onSaved }: NewCategoryModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(category);
  const [form, setForm] = useState<NewCategoryForm>(toForm(kind, category));
  const [types, setTypes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind !== "inventory") return;
    fetchInventoryCategoryTypes()
      .then(setTypes)
      .catch(() => {
        // Non-fatal — the field still accepts free text, it just
        // starts with an empty list of existing options to pick from.
      });
  }, [kind]);

  function updateField<K extends keyof NewCategoryForm>(key: K, value: NewCategoryForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (kind === "inventory" && !form.inventoryType.trim()) {
      setError("Inventory Type is required.");
      return;
    }
    if (!form.name.trim()) {
      setError("Category Name is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (kind === "inventory") {
        await (isEditMode
          ? updateInventoryCategory(category!.id, form)
          : createInventoryCategory(form));
      } else if (kind === "prep") {
        await (isEditMode ? updatePrepCategory(category!.id, form) : createPrepCategory(form));
      } else {
        await (isEditMode ? updateProductCategory(category!.id, form) : createProductCategory(form));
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
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Category" : "Add New Category"}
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

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-5">
          {kind === "inventory" && (
            <Field label="Inventory Type" required>
              {/* Searchable, and free-text: the list is existing types
                  for convenience, but a brand-new type is typed
                  straight in (allowCustom) — no separate "+ Add new
                  type…" mode to switch into anymore. */}
              <Combobox
                options={types.map((t) => ({ value: t, label: t }))}
                value={form.inventoryType}
                onChange={(v) => updateField("inventoryType", v)}
                placeholder="Search or type a new type…"
                emptyMessage="No match — keep typing to add it as a new type"
                allowCustom
              />
            </Field>
          )}

          <Field label="Category Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. Raw Syrup & Madu"
              className="input"
            />
          </Field>

          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Enter category description..."
              rows={3}
              className="input resize-none"
            />
          </Field>

          <Field label="Status">
            <select
              value={form.status}
              onChange={(e) => updateField("status", e.target.value as CategoryStatus)}
              className="input"
            >
              {(Object.entries(CATEGORY_STATUS_LABELS) as [CategoryStatus, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </Field>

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
              {submitting ? "Saving..." : "Save Category"}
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
