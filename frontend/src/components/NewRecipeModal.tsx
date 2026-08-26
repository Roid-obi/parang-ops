import { useEffect, useMemo, useState } from "react";
import { X, Trash2, Plus, BadgeCheck } from "lucide-react";
import {
  Menu,
  MenuSegment,
  MENU_SEGMENT_LABELS,
  NewMenuForm,
  NewMenuIngredientInput,
  IngredientSourceType,
} from "../types/menu";
import { RawIngredient, formatIngredientOptionLabel } from "../types/ingredient";
import { PreparedIngredient } from "../types/preparedIngredient";
import { fetchAllIngredients } from "../api/ingredients";
import { fetchAllPreparedIngredients } from "../api/preparedIngredients";
import { createMenu, updateMenu } from "../api/menus";

let rowIdCounter = 0;
function nextRowId() {
  rowIdCounter += 1;
  return `row-${rowIdCounter}`;
}

function emptyRow(): NewMenuIngredientInput {
  return { rowId: nextRowId(), sourceType: "RAW", ingredientId: "", quantity: "" };
}

const EMPTY_FORM = (): NewMenuForm => ({
  menuName: "",
  majooSku: "",
  segment: "ESPRESSO_BASED",
  sellingPrice: "",
  ingredients: [emptyRow()],
});

function menuToForm(menu: Menu): NewMenuForm {
  return {
    menuName: menu.menuName,
    majooSku: menu.majooSku ?? "",
    segment: menu.segment,
    sellingPrice: String(menu.sellingPrice),
    ingredients: menu.ingredients.length
      ? menu.ingredients.map((mi) => ({
          rowId: nextRowId(),
          sourceType: mi.sourceType,
          ingredientId: (mi.sourceType === "RAW" ? mi.rawIngredientId : mi.preparedIngredientId) ?? "",
          quantity: String(mi.quantity),
        }))
      : [emptyRow()],
  };
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** Combined ingredient lookup, keyed as "RAW:<id>" / "PREPARED:<id>"
 * so a single Map can resolve either pool without collisions between
 * a raw and prepared ingredient that happen to share a uuid prefix. */
function makeKey(sourceType: IngredientSourceType, id: string) {
  return `${sourceType}:${id}`;
}

/** Unit cost, mirroring the backend's formulas for each pool, so the
 * modal's live preview matches what will actually be saved:
 * RawIngredient = hargaBeli/stok (purchase price basis), PreparedIngredient
 * = totalCostBasis/stok (weighted-average produced cost). */
function unitCostOf(
  sourceType: IngredientSourceType,
  ingredient?: RawIngredient | PreparedIngredient
): number {
  if (!ingredient) return 0;
  if (sourceType === "RAW") {
    const raw = ingredient as RawIngredient;
    if (!raw.hargaBeli || !raw.stok) return 0;
    return raw.hargaBeli / raw.stok;
  }
  const prepared = ingredient as PreparedIngredient;
  if (!prepared.totalCostBasis || !prepared.stok) return 0;
  return prepared.totalCostBasis / prepared.stok;
}

interface NewRecipeModalProps {
  onClose: () => void;
  onSaved: (menu: Menu) => void;
  /** Pass an existing menu to switch the modal into edit mode. */
  menu?: Menu;
}

export default function NewRecipeModal({
  onClose,
  onSaved,
  menu,
}: NewRecipeModalProps) {
  const isEditMode = Boolean(menu);
  const [form, setForm] = useState<NewMenuForm>(
    menu ? menuToForm(menu) : EMPTY_FORM()
  );
  const [rawOptions, setRawOptions] = useState<RawIngredient[]>([]);
  const [preparedOptions, setPreparedOptions] = useState<PreparedIngredient[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchAllIngredients(), fetchAllPreparedIngredients()])
      .then(([raw, prepared]) => {
        setRawOptions(raw);
        setPreparedOptions(prepared);
      })
      .catch(() => setError("Failed to load ingredients from inventory."))
      .finally(() => setLoadingOptions(false));
  }, []);

  const ingredientByKey = useMemo(() => {
    const map = new Map<string, RawIngredient | PreparedIngredient>();
    rawOptions.forEach((i) => map.set(makeKey("RAW", i.id), i));
    preparedOptions.forEach((i) => map.set(makeKey("PREPARED", i.id), i));
    return map;
  }, [rawOptions, preparedOptions]);

  function updateField<K extends keyof NewMenuForm>(key: K, value: NewMenuForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateRow(rowId: string, patch: Partial<NewMenuIngredientInput>) {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((row) =>
        row.rowId === rowId ? { ...row, ...patch } : row
      ),
    }));
  }

  function addRow() {
    setForm((prev) => ({ ...prev, ingredients: [...prev.ingredients, emptyRow()] }));
  }

  function removeRow(rowId: string) {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((row) => row.rowId !== rowId),
    }));
  }

  // Live profitability preview — same formula as the backend's
  // computeProfitability, so this box updates instantly as the user
  // picks ingredients, types quantities, or edits selling price.
  const { totalCogs, margin, costPercentage } = useMemo(() => {
    const cogs = form.ingredients.reduce((sum, row) => {
      const ingredient = ingredientByKey.get(makeKey(row.sourceType, row.ingredientId));
      const quantity = Number(row.quantity);
      if (!ingredient || !quantity) return sum;
      return sum + unitCostOf(row.sourceType, ingredient) * quantity;
    }, 0);
    const price = Number(form.sellingPrice) || 0;
    const marginValue = price - cogs;
    const costPct = price > 0 ? (cogs / price) * 100 : 0;
    return { totalCogs: cogs, margin: marginValue, costPercentage: costPct };
  }, [form.ingredients, form.sellingPrice, ingredientByKey]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validRows = form.ingredients.filter((r) => r.ingredientId && r.quantity);

    if (!form.menuName || !form.sellingPrice) {
      setError("Menu name and selling price are required.");
      return;
    }
    if (validRows.length === 0) {
      setError("Add at least one ingredient with a quantity.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = isEditMode
        ? await updateMenu(menu!.id, form)
        : await createMenu(form);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Recipe" : "Create New Recipe"}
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

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-6">
          {/* Top fields */}
          <div className="grid grid-cols-3 gap-4">
            <Field label="Menu Name" required>
              <input
                type="text"
                value={form.menuName}
                onChange={(e) => updateField("menuName", e.target.value)}
                placeholder="e.g., Iced Americano"
                className="input"
              />
            </Field>
            <Field label="Majoo SKU">
              <input
                type="text"
                value={form.majooSku}
                onChange={(e) => updateField("majooSku", e.target.value)}
                placeholder="e.g., PRG-XXX-XX"
                className="input"
              />
            </Field>
            <Field label="Selling Price" required>
              <div className="flex items-center gap-2 w-full rounded-md border border-gray-200 px-3 py-2 focus-within:ring-2 focus-within:ring-gray-900/10 focus-within:border-gray-400">
                <span className="text-parang-subtle text-sm">Rp</span>
                <input
                  type="number"
                  min="0"
                  value={form.sellingPrice}
                  onChange={(e) =>
                    updateField("sellingPrice", e.target.value.replace(/[^0-9]/g, ""))
                  }
                  placeholder="e.g., 25.000"
                  className="w-full text-sm outline-none bg-transparent"
                />
              </div>
            </Field>
          </div>

          <Field
            label="Segment"
            required
            hint="Which Sales Log Net Income slice this menu item counts toward."
          >
            <select
              value={form.segment}
              onChange={(e) => updateField("segment", e.target.value as MenuSegment)}
              className="input"
            >
              {(Object.entries(MENU_SEGMENT_LABELS) as [MenuSegment, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </Field>

          {/* Recipe ingredients */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">
                Recipe Ingredients
              </span>
              <span className="text-xs text-parang-subtle">
                Draws from both Raw Ingredients and Prep Log outputs
              </span>
            </div>

            <div className="space-y-3">
              {form.ingredients.map((row) => {
                const ingredient = ingredientByKey.get(makeKey(row.sourceType, row.ingredientId));
                const rowCost = ingredient
                  ? unitCostOf(row.sourceType, ingredient) * (Number(row.quantity) || 0)
                  : 0;
                return (
                  <div
                    key={row.rowId}
                    className="flex items-end gap-3 bg-gray-50/60 border border-parang-divider rounded-lg p-3"
                  >
                    <div className="flex-1 min-w-0">
                      <span className="block text-xs text-parang-subtle mb-1">
                        Ingredient
                      </span>
                      <select
                        value={row.ingredientId ? `${row.sourceType}:${row.ingredientId}` : ""}
                        onChange={(e) => {
                          const [sourceType, id] = e.target.value.split(":") as [
                            IngredientSourceType,
                            string
                          ];
                          updateRow(row.rowId, { sourceType, ingredientId: id ?? "" });
                        }}
                        className="input"
                        disabled={loadingOptions}
                      >
                        <option value="">
                          {loadingOptions ? "Loading..." : "Select Ingredients..."}
                        </option>
                        <optgroup label="Raw Ingredients">
                          {rawOptions.map((opt) => (
                            <option key={opt.id} value={`RAW:${opt.id}`}>
                              {formatIngredientOptionLabel(opt)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Prep Log Outputs">
                          {preparedOptions.map((opt) => (
                            <option key={opt.id} value={`PREPARED:${opt.id}`}>
                              {opt.name} — sisa {opt.stok}{opt.satuan}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div className="w-24 shrink-0">
                      <span className="block text-xs text-parang-subtle mb-1">Type</span>
                      <div
                        className={`input flex items-center justify-center font-medium ${
                          row.sourceType === "PREPARED"
                            ? "bg-info-container text-parang-text"
                            : "bg-gray-100 text-parang-subtle"
                        }`}
                      >
                        {row.ingredientId ? (row.sourceType === "RAW" ? "Raw" : "Prepared") : "—"}
                      </div>
                    </div>

                    <div className="w-32 shrink-0">
                      <span className="block text-xs text-parang-subtle mb-1">
                        Quantity/Vol/Amount
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.quantity}
                          onChange={(e) =>
                            updateRow(row.rowId, { quantity: e.target.value })
                          }
                          placeholder="0"
                          className="input"
                        />
                        <span className="text-xs text-parang-subtle font-mono whitespace-nowrap">
                          {ingredient?.satuan ?? ""}
                        </span>
                      </div>
                    </div>

                    <div className="w-24 shrink-0 text-right">
                      <span className="block text-xs text-parang-subtle mb-1">Cost</span>
                      <p className="text-sm font-medium text-parang-text font-mono">
                        {rowCost ? formatRupiah(rowCost) : "—"}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeRow(row.rowId)}
                      className="p-2 text-parang-subtle hover:text-status-low shrink-0"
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
              onClick={addRow}
              className="w-full mt-3 flex items-center justify-center gap-2 border border-dashed border-parang-outline rounded-lg py-3 text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              <Plus className="w-4 h-4" />
              Add Another Ingredient
            </button>
          </div>

          {/* Profitability Analysis */}
          <div className="bg-info-container rounded-lg p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-4">
              Profitability Analysis
            </p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Total COGS
                </p>
                <p className="text-lg font-bold text-parang-text">
                  {formatRupiah(totalCogs)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Margin
                </p>
                <p
                  className={`text-lg font-bold ${
                    margin >= 0 ? "text-status-instock" : "text-status-low"
                  }`}
                >
                  {formatRupiah(margin)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Cost Percentage
                </p>
                <p className="text-lg font-bold text-parang-text">
                  {costPercentage.toFixed(0)}%
                </p>
              </div>
            </div>
          </div>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between pt-2 border-t border-parang-divider">
            <span className="flex items-center gap-2 text-sm text-status-instock">
              <BadgeCheck className="w-4 h-4" />
              Auto-calculate cost enabled
            </span>
            <div className="flex gap-3">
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
                {submitting
                  ? "Saving..."
                  : isEditMode
                  ? "Save Changes"
                  : "Save Recipe"}
              </button>
            </div>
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
      <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
