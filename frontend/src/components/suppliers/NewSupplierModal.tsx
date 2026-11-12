import { useState } from "react";
import { Plus, X } from "lucide-react";
import { createSupplier, updateSupplier } from "../../api/suppliers";
import {
  EMPTY_SUPPLIER_FORM,
  NewSupplierForm,
  Supplier,
  SupplierStatus,
} from "../../types/supplier";
import LinkedInventoryTable from "./LinkedInventoryTable";
import SelectStockItemsModal from "./SelectStockItemsModal";

interface NewSupplierModalProps {
  supplier?: Supplier;
  /** Only needed in edit mode, to pre-fill "Linked Inventory Items" —
   * the list endpoint doesn't include the full item detail, only
   * `totalItems`, so the page fetches the detail once before opening
   * this modal in edit mode (see Suppliers.tsx). */
  initialLinkedItems?: NewSupplierForm["stockItemDetails"];
  onClose: () => void;
  onSaved: () => void;
}

function toForm(
  supplier?: Supplier,
  initialLinkedItems?: NewSupplierForm["stockItemDetails"]
): NewSupplierForm {
  if (!supplier) return EMPTY_SUPPLIER_FORM;
  const items = initialLinkedItems ?? [];
  return {
    supplierName: supplier.supplierName,
    contactPerson: supplier.contactPerson ?? "",
    phone: supplier.phone ?? "",
    notes: supplier.notes ?? "",
    status: supplier.status,
    stockItemIds: items.map((i) => i.id),
    stockItemDetails: items,
  };
}

/**
 * "Add New Supplier" / "Edit Supplier" — Basic Information fields
 * plus the Linked Inventory Items table, matching the reference
 * modal exactly. Picking items always goes through Select Stock
 * Items (never typed here) — see that modal's own comment on why.
 */
export default function NewSupplierModal({
  supplier,
  initialLinkedItems,
  onClose,
  onSaved,
}: NewSupplierModalProps) {
  const isEditMode = Boolean(supplier);
  const [form, setForm] = useState<NewSupplierForm>(toForm(supplier, initialLinkedItems));
  const [selectModalOpen, setSelectModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField<K extends keyof NewSupplierForm>(key: K, value: NewSupplierForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function removeItem(id: string) {
    setForm((prev) => ({
      ...prev,
      stockItemIds: prev.stockItemIds.filter((i) => i !== id),
      stockItemDetails: prev.stockItemDetails.filter((i) => i.id !== id),
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.supplierName.trim()) {
      setError("Supplier Name is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isEditMode) {
        await updateSupplier(supplier!.id, form);
      } else {
        await createSupplier(form);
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
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider shrink-0">
          <h2 className="text-xl font-bold text-parang-text">
            {isEditMode ? "Edit Supplier" : "Add New Supplier"}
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

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-4 sm:px-6 py-5 space-y-5 overflow-y-auto flex-1">
            <Field label="Supplier Name" required>
              <input
                type="text"
                value={form.supplierName}
                onChange={(e) => updateField("supplierName", e.target.value)}
                placeholder="e.g. Gayo Highlands Co."
                className="input"
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Contact Person">
                <input
                  type="text"
                  value={form.contactPerson}
                  onChange={(e) => updateField("contactPerson", e.target.value)}
                  placeholder="Full name"
                  className="input"
                />
              </Field>
              <Field label="Phone Number">
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="e.g., 08XX-XXXX-XXXX"
                  className="input"
                />
              </Field>
            </div>

            <Field label="Notes">
              <textarea
                value={form.notes}
                onChange={(e) => updateField("notes", e.target.value)}
                placeholder="Special delivery instructions or terms"
                rows={3}
                className="input resize-none"
              />
            </Field>

            <div>
              <span className="block text-sm text-parang-text mb-2">Status</span>
              <div className="flex items-center gap-6">
                {(["ACTIVE", "INACTIVE"] as SupplierStatus[]).map((value) => (
                  <label key={value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="supplier-status"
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
            </div>

            <div className="border-t border-parang-divider pt-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-bold text-parang-text">Linked Inventory Items</h3>
                  <p className="text-sm text-parang-subtle">
                    Select inventory items supplied by this supplier
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Add Inventory Item
                </button>
              </div>

              <LinkedInventoryTable items={form.stockItemDetails} onRemove={removeItem} />
            </div>

            {error && (
              <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-parang-divider shrink-0">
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
              {submitting ? "Saving..." : "Save Supplier"}
            </button>
          </div>
        </form>
      </div>

      {selectModalOpen && (
        <SelectStockItemsModal
          initiallySelectedIds={form.stockItemIds}
          currentSupplierId={supplier?.id}
          onClose={() => setSelectModalOpen(false)}
          onConfirm={(items) => {
            setForm((prev) => ({
              ...prev,
              stockItemIds: items.map((i) => i.id),
              stockItemDetails: items,
            }));
          }}
        />
      )}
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
      <span className="block text-sm text-parang-text mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
    </label>
  );
}
