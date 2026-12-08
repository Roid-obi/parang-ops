import { useEffect, useMemo, useState } from "react";
import { X, User, Plus } from "lucide-react";
import { EMPTY_PREP_LOG_FORM, NewPrepLogForm, PrepBatch } from "../../types/prepLog";
import { fetchPrepBatches } from "../../api/prepBatches";
import PrepBatchFormModal from "./PrepBatchFormModal";
import { formatBatchRange } from "./prepBatchUtils";
import { PrepCategory } from "../../types/category";
import { PrepItem } from "../../types/prepItem";
import { fetchActivePrepCategories, fetchAllPrepItems } from "../../api/prep";
import { createPrepLog } from "../../api/prepLogs";
import { useAuth } from "../../context/AuthContext";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface AddPrepLogModalProps {
  onClose: () => void;
  onSaved: () => void;
  /** The page's selected year/month (month 1–12) and batch, used as the
   * starting point of the Batch field. Falls back to the current month. */
  defaultYear?: number;
  defaultMonth?: number;
  defaultBatchId?: string;
}

/**
 * Records one production batch of a Master Data › Prep Items recipe.
 *
 * Nothing about the batch is typed: picking the recipe fills in its
 * ingredient list and total output, and Prepped By comes from the
 * PIN-unlocked staff member. Prep Category is a narrowing control only
 * — it isn't submitted, since the chosen prep item already carries it.
 * The server re-derives inputs and output from `prepItemId` rather than
 * trusting anything posted.
 */
export default function AddPrepLogModal({
  onClose,
  onSaved,
  defaultYear,
  defaultMonth,
  defaultBatchId,
}: AddPrepLogModalProps) {
  useLockBodyScroll();
  const { staff } = useAuth();
  const [categories, setCategories] = useState<PrepCategory[]>([]);
  const [prepItems, setPrepItems] = useState<PrepItem[]>([]);
  const [form, setForm] = useState<NewPrepLogForm>(() => ({
    ...EMPTY_PREP_LOG_FORM,
    prepBatchId: defaultBatchId ?? "",
    preppedBy: staff?.nickname ?? "",
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Batch field: which month's batches to choose from ("YYYY-MM").
  const [batchPeriod, setBatchPeriod] = useState(() => {
    const now = new Date();
    const y = defaultYear ?? now.getFullYear();
    const m = defaultMonth ?? now.getMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  });
  const [periodYear, periodMonth] = batchPeriod.split("-").map(Number);
  const [batches, setBatches] = useState<PrepBatch[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [creatingBatch, setCreatingBatch] = useState(false);

  useEffect(() => {
    if (!periodYear || !periodMonth) return;
    let cancelled = false;
    setBatchesLoading(true);
    fetchPrepBatches(periodYear, periodMonth)
      .then((list) => {
        if (cancelled) return;
        setBatches(list);
        // Keep the chosen batch if it's in this month, else preselect
        // the month's latest batch — the one most likely being worked on.
        setForm((p) =>
          list.some((b) => b.id === p.prepBatchId)
            ? p
            : { ...p, prepBatchId: list.length ? list[list.length - 1].id : "" }
        );
      })
      .catch((err) => {
        console.error("Failed to load prep batches:", err);
        if (!cancelled) setBatches([]);
      })
      .finally(() => {
        if (!cancelled) setBatchesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [periodYear, periodMonth]);

  useEffect(() => {
    fetchActivePrepCategories()
      .then(setCategories)
      .catch((err) => console.error("Failed to load prep categories:", err));
    fetchAllPrepItems()
      .then((items) => setPrepItems(items.filter((i) => i.status === "ACTIVE")))
      .catch((err) => console.error("Failed to load prep items:", err));
  }, []);

  // Only prep items in the chosen category — per spec, the dropdown
  // never offers a recipe from outside it.
  const itemsInCategory = useMemo(
    () => (form.prepCategoryId ? prepItems.filter((i) => i.prepCategoryId === form.prepCategoryId) : []),
    [prepItems, form.prepCategoryId]
  );

  const selected = prepItems.find((i) => i.id === form.prepItemId);

  // How many pcs of the recipe are being prepared — scales every
  // ingredient and the yield. Invalid input previews as 1.
  const qtyNum = Number(form.quantity);
  const qtyValid = Number.isInteger(qtyNum) && qtyNum >= 1;
  const multiplier = qtyValid ? qtyNum : 1;
  // Round off float noise (0.1 × 3 = 0.30000000000000004).
  const scale = (n: number) => Math.round(n * multiplier * 10000) / 10000;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.prepCategoryId) {
      setError("Select a prep category.");
      return;
    }
    if (!form.prepItemId) {
      setError("Select a source prep item.");
      return;
    }
    if (!qtyValid) {
      setError("Quantity must be a whole number of at least 1 pcs.");
      return;
    }
    if (!form.prepBatchId) {
      setError("Select a batch — or add one with \"+ Batch\".");
      return;
    }
    if (!form.preppedBy.trim()) {
      setError(
        "Couldn't detect the logged-in staff member — please lock the app and re-enter your PIN."
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createPrepLog(form);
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
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Add Prep Logs</h2>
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
          <Field label="Prep Category" required>
            <Combobox
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              value={form.prepCategoryId}
              onChange={(v) =>
                // Whatever was picked belonged to the previous category,
                // so it can't carry over.
                setForm((p) => ({ ...p, prepCategoryId: v, prepItemId: "" }))
              }
              placeholder="Search prep categories…"
              emptyMessage="No prep category matches"
            />
          </Field>

          <Field label="Source Prep Items" required>
            <Combobox
              options={itemsInCategory.map((item) => ({
                value: item.id,
                label: item.name,
                meta: item.baseUnit ? `${item.outputQty} ${item.baseUnit} per batch` : undefined,
              }))}
              value={form.prepItemId}
              onChange={(v) => setForm((p) => ({ ...p, prepItemId: v }))}
              disabled={!form.prepCategoryId}
              placeholder={
                form.prepCategoryId ? "Search prep items…" : "Select a prep category first"
              }
              emptyMessage="No prep item matches"
            />
          </Field>

          {form.prepCategoryId && itemsInCategory.length === 0 && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              No active prep items in this category — define one on Master Data › Prep Items first.
            </p>
          )}

          <Field
            label="Quantity Prepared (pcs)"
            required
            hint="How many pcs of this recipe were made — ingredients and yield below are multiplied by it."
          >
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={form.quantity}
              onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
              className="input"
            />
          </Field>

          {/* Ingredients — read straight off the chosen recipe. */}
          <div>
            <p className="text-sm font-medium text-parang-text mb-2">Ingredients</p>
            {!selected ? (
              <p className="text-sm text-parang-subtle">
                Pick a prep item to see what it consumes.
              </p>
            ) : (
              <>
                <ul className="space-y-2">
                  {selected.ingredients.map((ing) => (
                    <li key={ing.id} className="flex items-center justify-between gap-3 text-sm py-1 border-b border-gray-100 last:border-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0 ${
                            ing.sourceType === "RAW"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : ing.sourceType === "PREP"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : "bg-parang-highlight text-accent-primary border border-parang-outline/40"
                          }`}
                        >
                          {ing.sourceType === "RAW"
                            ? "Stock List"
                            : ing.sourceType === "PREP"
                            ? "Prep Item"
                            : "Repacked"}
                        </span>
                        <span className="text-parang-text font-medium truncate">{ing.name}</span>
                      </div>
                      <span className="font-semibold text-parang-text whitespace-nowrap shrink-0">
                        {scale(ing.qty)} {ing.unit}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-end gap-4 mt-3 pt-3 border-t-2 border-parang-text">
                  <span className="text-sm text-parang-subtle font-medium">
                    {multiplier > 1 ? `Total Yield (${multiplier} pcs):` : "Batch Yield:"}
                  </span>
                  <span className="text-sm font-bold font-mono text-parang-text whitespace-nowrap">
                    {scale(selected.outputQty)} {selected.baseUnit ?? ""}
                  </span>
                </div>
                <p className="text-xs text-parang-subtle mt-2">
                  Repacked items are drawn from Repacked Stock (FIFO); stock list items are drawn directly from actual inventory.
                </p>
              </>
            )}
          </div>

          {/* Batch — which monthly batch this log is filed under. */}
          <div>
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Batch <span className="text-status-low">*</span>
            </span>
            <div className="grid grid-cols-[10rem_1fr] gap-3">
              <input
                type="month"
                value={batchPeriod}
                onChange={(e) => e.target.value && setBatchPeriod(e.target.value)}
                className="input"
                aria-label="Batch month"
              />
              <div className="flex gap-2">
                <select
                  value={form.prepBatchId}
                  onChange={(e) => setForm((p) => ({ ...p, prepBatchId: e.target.value }))}
                  disabled={batchesLoading || batches.length === 0}
                  className="input flex-1 min-w-0"
                  aria-label="Batch"
                >
                  {batchesLoading ? (
                    <option value="">Loading...</option>
                  ) : batches.length === 0 ? (
                    <option value="">No batches this month</option>
                  ) : (
                    batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        Batch {b.batchNumber} ({formatBatchRange(b)})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => setCreatingBatch(true)}
                  disabled={batchesLoading}
                  className="flex items-center gap-1 px-3 rounded-md border border-dashed border-accent-primary text-accent-primary text-sm font-medium hover:bg-parang-highlight disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Batch
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Prepped by" hint="From your logged-in PIN — see Staff.">
              <div className="relative">
                <input
                  type="text"
                  readOnly
                  value={staff ? `${staff.nickname} (${staff.fullName})` : ""}
                  className="input bg-gray-50 text-parang-subtle pr-10"
                />
                <User className="w-4 h-4 text-parang-subtle absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </Field>

            <Field label="Prep Date" hint="Free — needn't fall inside the batch's dates. Empty = today.">
              <input
                type="date"
                value={form.preparedAt}
                onChange={(e) => setForm((p) => ({ ...p, preparedAt: e.target.value }))}
                className="input"
              />
            </Field>
          </div>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-parang-divider">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Item"}
            </button>
          </div>
        </form>
      </div>

      {creatingBatch && (
        <PrepBatchFormModal
          year={periodYear}
          month={periodMonth}
          batches={batches}
          onClose={() => setCreatingBatch(false)}
          onSaved={(saved) => {
            if (!saved) return;
            setBatches((prev) => [...prev, saved].sort((a, b) => a.batchNumber - b.batchNumber));
            setForm((p) => ({ ...p, prepBatchId: saved.id }));
          }}
        />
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
      <span className="block text-sm font-medium text-parang-text mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
