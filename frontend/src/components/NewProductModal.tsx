import { useEffect, useMemo, useState } from "react";
import { X, Trash2, Plus, BadgeCheck } from "lucide-react";
import {
  Menu,
  MenuSegment,
  MENU_SEGMENT_LABELS,
  NewMenuForm,
  NewMenuIngredientInput,
  IngredientSourceType,
  WasteBufferMode,
  WASTE_BUFFER_MODE_LABELS,
} from "../types/menu";
import { PackedStock } from "../types/packedStock";
import { PreparedIngredient } from "../types/preparedIngredient";
import { PrepItem } from "../types/prepItem";
import { ProductCategory } from "../types/category";
import { fetchAllPrepItems } from "../api/prep";
import { fetchActiveProductCategories } from "../api/categories";
import { createMenu, updateMenu } from "../api/menus";
import Combobox from "./Combobox";
import CurrencyInput from "./CurrencyInput";
import useLockBodyScroll from "./useLockBodyScroll";

let rowIdCounter = 0;
function nextRowId() {
  rowIdCounter += 1;
  return `row-${rowIdCounter}`;
}

function emptyRow(): NewMenuIngredientInput {
  return { rowId: nextRowId(), sourceType: "PACKED", ingredientId: "", quantity: "" };
}

const EMPTY_FORM = (): NewMenuForm => ({
  menuName: "",
  majooSku: "",
  segment: "ESPRESSO_BASED",
  productCategoryId: "",
  sellingPrice: "",
  wasteBufferMode: "",
  wasteBufferValue: "",
  ingredients: [emptyRow()],
});

function menuToForm(menu: Menu): NewMenuForm {
  return {
    menuName: menu.menuName,
    majooSku: menu.majooSku ?? "",
    segment: menu.segment,
    productCategoryId: menu.productCategoryId ?? "",
    sellingPrice: String(menu.sellingPrice),
    wasteBufferMode: menu.wasteBufferMode ?? "",
    wasteBufferValue: menu.wasteBufferValue ? String(menu.wasteBufferValue) : "",
    ingredients: menu.ingredients.length
      ? menu.ingredients.map((mi) => ({
          rowId: nextRowId(),
          sourceType: mi.sourceType,
          ingredientId: (mi.sourceType === "PACKED" ? mi.packedStockId : mi.preparedIngredientId) ?? "",
          quantity: String(mi.quantity),
        }))
      : [emptyRow()],
  };
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/**
 * A recipe line's unit cost, per base unit of the Prep Item.
 *
 * Products are priced on REFERENCE cost — the planned price from Stock
 * List — not the actual purchase-derived cost, so a product's costing
 * stays stable and quotable rather than moving with every purchase.
 * `currentUnitCostOf` is the actual-cost counterpart, shown alongside
 * for comparison only.
 */
function unitCostOf(prepItem?: PrepItem): number {
  return prepItem?.referenceCostPerBaseUnit ?? 0;
}

function currentUnitCostOf(prepItem?: PrepItem): number {
  return prepItem?.costPerBaseUnit ?? 0;
}

function satuanOf(prepItem?: PrepItem): string {
  return prepItem?.baseUnit ?? "";
}

/** Mirrors the backend's computeWasteBuffer exactly, so this modal's
 * live preview matches what will actually be saved. */
function computeWasteBuffer(
  mode: WasteBufferMode | "",
  value: string,
  ingredientCost: number
): number {
  const numericValue = Number(value);
  if (!mode || !numericValue) return 0;
  if (mode === "PERCENTAGE") return Math.round(ingredientCost * (numericValue / 100));
  return Math.round(numericValue);
}

interface NewProductModalProps {
  onClose: () => void;
  onSaved: (menu: Menu) => void;
  /** Pass an existing product to switch the modal into edit mode. */
  menu?: Menu;
}

/**
 * The "Create Product" / "Edit Product" modal — recipe ingredients can
 * only come from Repacked Stock (PACKED) or Prep Log outputs
 * (PREPARED); a raw ingredient can never be typed in directly, per
 * "it is not allowed to type an ingredient that are not on the Prep
 * Log and Repacked Stock datas." Type is purely derived from which
 * option was picked, never chosen independently.
 */
export default function NewProductModal({
  onClose,
  onSaved,
  menu,
}: NewProductModalProps) {
  useLockBodyScroll();
  const isEditMode = Boolean(menu);
  const [form, setForm] = useState<NewMenuForm>(
    menu ? menuToForm(menu) : EMPTY_FORM()
  );
  const [prepItemOptions, setPrepItemOptions] = useState<PrepItem[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<ProductCategory[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Straight from Master Data › Prep Items — not from Preparation
    // Log's stock pools. Both lists are 1:1, but reading the recipe
    // master means a product can be built before any batch has ever
    // been prepped, and the costs shown are the recipe's own. Recipes
    // with no pool yet can't be referenced, so they're dropped.
    fetchAllPrepItems()
      .then((items) =>
        setPrepItemOptions(items.filter((i) => i.prepStockId && i.status === "ACTIVE"))
      )
      .catch(() => setError("Failed to load Prep Items."))
      .finally(() => setLoadingOptions(false));

    // Non-fatal on its own — Product Category is optional, so a
    // failure here just leaves the dropdown showing only "None"
    // rather than blocking the whole form.
    fetchActiveProductCategories()
      .then(setCategoryOptions)
      .catch(() => {});
  }, []);

  // Keyed by the POOL id, since that's what a recipe row stores.
  const prepItemByStockId = useMemo(
    () => new Map(prepItemOptions.map((i) => [i.prepStockId!, i])),
    [prepItemOptions]
  );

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

  // Live profitability preview — same formulas as the backend's
  // serializeMenu, so this box updates instantly as the user picks
  // ingredients, types quantities, edits selling price, or adjusts
  // the Waste Buffer.
  const {
    ingredientCost,
    currentCost,
    wasteBufferAmount,
    totalCogs,
    margin,
    costPercentage,
  } = useMemo(() => {
    let currentTotal = 0;
    const cogs = form.ingredients.reduce((sum, row) => {
      const prepItem = prepItemByStockId.get(row.ingredientId);
      const quantity = Number(row.quantity);
      if (!prepItem || !quantity) return sum;
      currentTotal += currentUnitCostOf(prepItem) * quantity;
      // Reference cost is the basis every product figure is built on.
      return sum + unitCostOf(prepItem) * quantity;
    }, 0);
    const buffer = computeWasteBuffer(form.wasteBufferMode, form.wasteBufferValue, cogs);
    const total = cogs + buffer;
    const price = Number(form.sellingPrice) || 0;
    const marginValue = price - total;
    const costPct = price > 0 ? (total / price) * 100 : 0;
    return {
      ingredientCost: cogs,
      currentCost: currentTotal,
      wasteBufferAmount: buffer,
      totalCogs: total,
      margin: marginValue,
      costPercentage: costPct,
    };
  }, [form.ingredients, form.sellingPrice, form.wasteBufferMode, form.wasteBufferValue, prepItemByStockId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validRows = form.ingredients.filter((r) => r.ingredientId && r.quantity);

    if (!form.menuName || !form.sellingPrice) {
      setError("Product name and selling price are required.");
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
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl animate-scale-in max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Product" : "Create Product"}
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
            <Field label="Product Name" required>
              <input
                type="text"
                value={form.menuName}
                onChange={(e) => updateField("menuName", e.target.value)}
                placeholder="e.g., Iced Americano"
                className="input"
              />
            </Field>
            <Field label="SKU">
              <input
                type="text"
                value={form.majooSku}
                onChange={(e) => updateField("majooSku", e.target.value)}
                placeholder="e.g., PRG-ESP-01"
                className="input"
              />
            </Field>
            <Field label="Selling Price" required>
              <CurrencyInput
                value={form.sellingPrice}
                onChange={(raw) => updateField("sellingPrice", raw)}
                placeholder="25.000"
              />
            </Field>
          </div>

          {/* Segment is no longer asked for — Product Category below is
              the only grouping a person picks. The underlying
              Menu.segment column still exists and keeps its default so
              the Sales Log Net Income/COGS donuts keep working; it just
              isn't editable from here anymore. */}

          <Field
            label="Product Category"
            hint="Optional — Master Data › Category List's own grouping (Category List's Total Products count)."
          >
            <Combobox
              options={categoryOptions.map((c) => ({ value: c.id, label: c.name }))}
              value={form.productCategoryId}
              onChange={(v) => updateField("productCategoryId", v)}
              placeholder="Search product categories…"
              emptyMessage="No product category matches"
            />
          </Field>

          {/* Recipe ingredients */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">
                Recipe Ingredients
              </span>
              <span className="text-xs text-parang-subtle">
                Draws from Repacked Stock and Prep Log outputs only
              </span>
            </div>
            <p className="text-xs text-parang-subtle mb-3">
              Pastikan satuan (Gram/ML) sesuai dengan stok inventory.
            </p>

            <div className="space-y-3">
              {form.ingredients.map((row) => {
                const prepItem = prepItemByStockId.get(row.ingredientId);
                const rowCost = prepItem
                  ? unitCostOf(prepItem) * (Number(row.quantity) || 0)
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
                      {/* Prep Items only — a product is built from
                          prepped stock, never straight from a repacked
                          pack. The PACKED source type still exists so
                          recipes saved before this rule keep costing
                          correctly; it just can't be picked anymore. */}
                      <Combobox
                        options={prepItemOptions.map((opt) => ({
                          value: opt.prepStockId!,
                          label: opt.name,
                          meta: `${opt.prepCategoryName ?? "—"} · Rp ${Math.round(
                            opt.referenceCostPerBaseUnit
                          ).toLocaleString("id-ID")}/${opt.baseUnit ?? ""}`,
                        }))}
                        value={row.sourceType === "PREPARED" ? row.ingredientId : ""}
                        onChange={(id) =>
                          updateRow(row.rowId, { sourceType: "PREPARED", ingredientId: id })
                        }
                        placeholder={loadingOptions ? "Loading…" : "Search prep items…"}
                        emptyMessage="No prep item matches"
                        disabled={loadingOptions}
                      />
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
                        {row.ingredientId ? (row.sourceType === "PACKED" ? "Pack" : "Prep") : "—"}
                      </div>
                    </div>

                    <div className="w-48 shrink-0">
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
                          {satuanOf(prepItem)}
                        </span>
                      </div>
                    </div>

                    <div className="w-24 shrink-0 text-right">
                      <span className="block text-xs text-parang-subtle mb-1">Cost</span>
                      <p
                        className="text-sm font-medium text-parang-text font-mono"
                        title={
                          prepItem && !rowCost && row.quantity
                            ? "This prep item's recipe has no reference price yet — set Price per Unit on its Stock List sources."
                            : undefined
                        }
                      >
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

          {/* Waste Buffer — a manual safety-net estimate (spillage,
              failed shots, etc), kept as its own visible line in
              Profitability Analysis below rather than silently folded
              into ingredient cost. Distinct from Sales Log's WASTE
              transaction category, which tracks real waste as it
              actually happens. */}
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1">
              Waste Buffer (optional)
            </span>
            <p className="text-xs text-parang-subtle mb-3">
              A manual safety-net added on top of ingredient cost — e.g. for spillage or a
              failed shot. Always shown as its own line, never hidden inside ingredient cost.
            </p>
            <div className="flex items-end gap-3">
              <div className="w-48">
                <select
                  value={form.wasteBufferMode}
                  onChange={(e) => {
                    const mode = e.target.value as WasteBufferMode | "";
                    updateField("wasteBufferMode", mode);
                    if (!mode) updateField("wasteBufferValue", "");
                  }}
                  className="input"
                >
                  <option value="">None</option>
                  {(Object.entries(WASTE_BUFFER_MODE_LABELS) as [WasteBufferMode, string][]).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              {form.wasteBufferMode && (
                <div className="w-40">
                  <div className="flex items-center gap-1.5">
                    {form.wasteBufferMode === "FIXED" && (
                      <span className="text-parang-subtle text-sm">Rp</span>
                    )}
                    <input
                      type="number"
                      min="0"
                      step={form.wasteBufferMode === "PERCENTAGE" ? "0.1" : "1"}
                      value={form.wasteBufferValue}
                      onChange={(e) => updateField("wasteBufferValue", e.target.value)}
                      placeholder={form.wasteBufferMode === "PERCENTAGE" ? "e.g. 5" : "e.g. 500"}
                      className="input"
                    />
                    {form.wasteBufferMode === "PERCENTAGE" && (
                      <span className="text-parang-subtle text-sm">%</span>
                    )}
                  </div>
                </div>
              )}
              {wasteBufferAmount > 0 && (
                <p className="text-xs text-parang-subtle pb-2.5">
                  ≈ <span className="font-mono font-medium text-parang-text">
                    {formatRupiah(wasteBufferAmount)}
                  </span>{" "}
                  added to COGS
                </p>
              )}
            </div>
          </div>

          {/* Profitability Analysis */}
          <div className="bg-info-container rounded-lg p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-4">
              Profitability Analysis
            </p>

            {/* Level 4 of the cost hierarchy — all three derived from
                the linked Prep Items, none manually entered. Reference
                Cost is the basis Total Recipe Cost and margin are built
                on; Current Cost is shown for comparison only. */}
            <div className="grid grid-cols-3 gap-4 mb-4 pb-4 border-b border-parang-outline/30">
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Reference Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-text">
                  {formatRupiah(ingredientCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Current Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-subtle">
                  {currentCost ? formatRupiah(currentCost) : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                  Total Recipe Cost
                </p>
                <p className="text-base font-semibold font-mono text-parang-text">
                  {formatRupiah(totalCogs)}
                </p>
              </div>
            </div>

            {wasteBufferAmount > 0 && (
              <p className="text-xs text-parang-subtle mb-4 font-mono">
                {formatRupiah(ingredientCost)} (ingredients) + {formatRupiah(wasteBufferAmount)}{" "}
                (waste buffer) = {formatRupiah(totalCogs)}
              </p>
            )}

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
                className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
              >
                {submitting
                  ? "Saving..."
                  : isEditMode
                  ? "Save Changes"
                  : "Save Product"}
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
