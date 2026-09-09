import { useEffect, useMemo, useState } from "react";
import { X, Trash2, Plus, BadgeCheck, Package, Layers, ChefHat } from "lucide-react";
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
import { RepackedItem } from "../types/repackedItem";
import { RawIngredient } from "../types/ingredient";
import { ProductCategory } from "../types/category";
import { fetchAllPrepItems } from "../api/prep";
import { fetchAllRepackedItems } from "../api/repackedItems";
import { fetchAllIngredients } from "../api/ingredients";
import { fetchActiveProductCategories } from "../api/categories";
import { createMenu, updateMenu } from "../api/menus";
import { getAlternativeUnits, convertUnit } from "../utils/unitConversion";
import Combobox from "./Combobox";
import CurrencyInput from "./CurrencyInput";
import useLockBodyScroll from "./useLockBodyScroll";

let rowIdCounter = 0;
function nextRowId() {
  rowIdCounter += 1;
  return `row-${rowIdCounter}`;
}

function emptyRow(): NewMenuIngredientInput {
  return { rowId: nextRowId(), sourceType: "PREPARED", ingredientId: "", quantity: "", inputUnit: "" };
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
          ingredientId:
            (mi.sourceType === "RAW"
              ? mi.rawIngredientId
              : mi.sourceType === "REPACKED"
              ? mi.repackedItemId
              : mi.sourceType === "PACKED"
              ? mi.packedStockId
              : mi.preparedIngredientId) ?? "",
          quantity: String(mi.quantity),
          inputUnit: mi.satuan,
        }))
      : [emptyRow()],
  };
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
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
 * draw from Prep Items, Repacked Items, and Stock List.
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
  const [repackedOptions, setRepackedOptions] = useState<RepackedItem[]>([]);
  const [rawOptions, setRawOptions] = useState<RawIngredient[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<ProductCategory[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetchAllPrepItems()
        .then((items) =>
          setPrepItemOptions(items.filter((i) => i.prepStockId && i.status === "ACTIVE"))
        )
        .catch(() => console.error("Failed to load Prep Items.")),
      fetchAllRepackedItems()
        .then((items) =>
          setRepackedOptions(items.filter((i) => i.status === "ACTIVE"))
        )
        .catch(() => console.error("Failed to load Repacked Items.")),
      fetchAllIngredients()
        .then(setRawOptions)
        .catch(() => console.error("Failed to load Stock List items.")),
      fetchActiveProductCategories()
        .then(setCategoryOptions)
        .catch(() => {}),
    ]).finally(() => setLoadingOptions(false));
  }, []);

  const prepItemByStockId = useMemo(
    () => new Map(prepItemOptions.map((i) => [i.prepStockId!, i])),
    [prepItemOptions]
  );
  const repackedById = useMemo(
    () => new Map(repackedOptions.map((i) => [i.id, i])),
    [repackedOptions]
  );
  const rawById = useMemo(
    () => new Map(rawOptions.map((i) => [i.id, i])),
    [rawOptions]
  );

  const prepOptions = useMemo(
    () =>
      prepItemOptions.map((opt) => ({
        value: opt.prepStockId!,
        label: opt.name,
        meta: `${opt.prepCategoryName ?? "—"} · Rp ${Math.round(
          opt.referenceCostPerBaseUnit
        ).toLocaleString("id-ID")}/${opt.baseUnit ?? ""}`,
      })),
    [prepItemOptions]
  );

  const repackOptions = useMemo(
    () =>
      repackedOptions.map((opt) => ({
        value: opt.id,
        label: opt.name,
        meta: `${opt.packSize} ${opt.baseUnit}/pack · Rp ${Math.round(
          opt.referenceCostPerUnit
        ).toLocaleString("id-ID")}/pack`,
      })),
    [repackedOptions]
  );

  const rawOptionsList = useMemo(
    () =>
      rawOptions.map((opt) => ({
        value: opt.id,
        label: opt.namaBahan,
        meta: `Stok: ${opt.stok} ${opt.satuan} · Rp ${Math.round(
          opt.referenceCostPerBaseUnit
        ).toLocaleString("id-ID")}/${opt.satuan}`,
      })),
    [rawOptions]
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
      ingredients:
        prev.ingredients.length > 1
          ? prev.ingredients.filter((row) => row.rowId !== rowId)
          : [emptyRow()],
    }));
  }

  // Live profitability preview — calculates reference and current cost
  // according to each row's source type (Prep, Repack, or Stock List).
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
      const quantity = Number(row.quantity);
      if (!row.ingredientId || !quantity) return sum;

      let ref = 0;
      let curr = 0;
      let baseUnit = "";

      if (row.sourceType === "PREPARED") {
        const prep = prepItemByStockId.get(row.ingredientId);
        if (prep) {
          ref = prep.referenceCostPerBaseUnit;
          curr = prep.costPerBaseUnit;
          baseUnit = prep.baseUnit ?? "";
        }
      } else if (row.sourceType === "RAW") {
        const raw = rawById.get(row.ingredientId);
        if (raw) {
          ref = raw.referenceCostPerBaseUnit;
          curr = raw.currentCostPerBaseUnit;
          baseUnit = raw.satuan;
        }
      } else {
        const repack = repackedById.get(row.ingredientId);
        if (repack) {
          ref = repack.referenceCostPerUnit;
          curr = repack.currentCostPerUnit;
          baseUnit = "pack";
        }
      }

      // Convert quantity to base unit if a different unit was selected
      let baseQuantity = quantity;
      if (row.inputUnit && row.inputUnit !== baseUnit) {
        const converted = convertUnit(quantity, row.inputUnit, baseUnit);
        if (converted !== null) baseQuantity = converted;
      }

      currentTotal += curr * baseQuantity;
      return sum + ref * baseQuantity;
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
  }, [form.ingredients, form.sellingPrice, form.wasteBufferMode, form.wasteBufferValue, prepItemByStockId, repackedById, rawById]);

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
      // Convert quantities before saving
      const payload = {
        ...form,
        ingredients: validRows.map((r) => {
          let baseUnit = "";
          if (r.sourceType === "PREPARED") baseUnit = prepItemByStockId.get(r.ingredientId)?.baseUnit ?? "";
          else if (r.sourceType === "RAW") baseUnit = rawById.get(r.ingredientId)?.satuan ?? "";
          else baseUnit = "pack";

          let finalQuantity = Number(r.quantity);
          if (r.inputUnit && r.inputUnit !== baseUnit) {
            const converted = convertUnit(finalQuantity, r.inputUnit, baseUnit);
            if (converted !== null) finalQuantity = converted;
          }
          return { ...r, quantity: String(finalQuantity) };
        }),
      };

      const saved = isEditMode
        ? await updateMenu(menu!.id, payload)
        : await createMenu(payload);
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
                Recipe Ingredients<span className="text-status-low"> *</span>
              </span>
              <span className="text-xs text-parang-subtle">
                Choose source: Prep Items, Repacked, or Stock List
              </span>
            </div>
            <p className="text-xs text-parang-subtle mb-3">
              Pastikan satuan (Gram/ML/pack) sesuai dengan stok inventory.
            </p>

            <div className="space-y-3">
              {form.ingredients.map((row) => {
                let picked: {
                  name: string;
                  unit: string;
                  referenceCost: number;
                  currentCost: number;
                  packSize?: number;
                  baseUnit?: string;
                } | undefined;

                if (row.sourceType === "PREPARED") {
                  const prep = prepItemByStockId.get(row.ingredientId);
                  if (prep) {
                    picked = {
                      name: prep.name,
                      unit: prep.baseUnit ?? "",
                      referenceCost: prep.referenceCostPerBaseUnit,
                      currentCost: prep.costPerBaseUnit,
                    };
                  }
                } else if (row.sourceType === "RAW") {
                  const raw = rawById.get(row.ingredientId);
                  if (raw) {
                    picked = {
                      name: raw.namaBahan,
                      unit: raw.satuan,
                      referenceCost: raw.referenceCostPerBaseUnit,
                      currentCost: raw.currentCostPerBaseUnit,
                    };
                  }
                } else {
                  // REPACKED or PACKED
                  const repack = repackedById.get(row.ingredientId);
                  if (repack) {
                    picked = {
                      name: repack.name,
                      unit: "pack",
                      referenceCost: repack.referenceCostPerUnit,
                      currentCost: repack.currentCostPerUnit,
                      packSize: repack.packSize,
                      baseUnit: repack.baseUnit,
                    };
                  }
                }

                // If ingredient is selected but inputUnit hasn't been set yet, or if it changed, default it
                if (picked && (!row.inputUnit || (row.inputUnit !== picked.unit && !getAlternativeUnits(picked.unit).includes(row.inputUnit)))) {
                  row.inputUnit = picked.unit;
                }
                
                const alternativeUnits = picked ? [picked.unit, ...getAlternativeUnits(picked.unit)] : [];

                let baseQuantity = Number(row.quantity) || 0;
                if (picked && row.inputUnit && row.inputUnit !== picked.unit) {
                  const converted = convertUnit(baseQuantity, row.inputUnit, picked.unit);
                  if (converted !== null) baseQuantity = converted;
                }

                const rowCost = picked
                  ? (picked.referenceCost || 0) * baseQuantity
                  : 0;

                const isPrep = row.sourceType === "PREPARED";
                const isRaw = row.sourceType === "RAW";
                const isRepack = row.sourceType === "REPACKED" || row.sourceType === "PACKED";

                const currentOptions = isPrep
                  ? prepOptions
                  : isRaw
                  ? rawOptionsList
                  : repackOptions;

                const currentPlaceholder = isPrep
                  ? "Search prep item…"
                  : isRaw
                  ? "Search stock list item…"
                  : "Search repacked item…";

                const currentEmptyMessage = isPrep
                  ? "No prep item matches"
                  : isRaw
                  ? "No stock list item matches"
                  : "No repacked item matches";

                return (
                  <div
                    key={row.rowId}
                    className="p-3.5 rounded-lg border border-parang-divider bg-gray-50/50 space-y-2.5"
                  >
                    {/* Header of Row: Source Type Toggle + Delete Button */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex rounded-md p-0.5 bg-gray-200/80">
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.rowId, { sourceType: "PREPARED", ingredientId: "" })
                          }
                          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            isPrep
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <ChefHat className="w-3.5 h-3.5 text-accent-primary" />
                          Prep Item
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.rowId, { sourceType: "REPACKED", ingredientId: "" })
                          }
                          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            isRepack
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <Package className="w-3.5 h-3.5 text-purple-600" />
                          Repacked
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.rowId, { sourceType: "RAW", ingredientId: "" })
                          }
                          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                            isRaw
                              ? "bg-white text-parang-text shadow-sm font-semibold"
                              : "text-parang-subtle hover:text-parang-text"
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 text-amber-600" />
                          Stock List
                        </button>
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

                    {/* Columns: Ingredient, Type, Quantity/Vol/Amount, Cost */}
                    <div className="flex items-end gap-3">
                      {/* 1. Ingredient Combobox */}
                      <div className="flex-1 min-w-0">
                        <span className="block text-xs text-parang-subtle mb-1">
                          Ingredient
                        </span>
                        <Combobox
                          options={currentOptions}
                          value={row.ingredientId}
                          onChange={(v) => updateRow(row.rowId, { ingredientId: v })}
                          placeholder={
                            loadingOptions
                              ? "Loading…"
                              : isPrep
                              ? "Search prep items…"
                              : isRaw
                              ? "Search stock list items…"
                              : "Search repacked items…"
                          }
                          emptyMessage={
                            isPrep
                              ? "No prep item matches"
                              : isRaw
                              ? "No stock list item matches"
                              : "No repacked item matches"
                          }
                          disabled={loadingOptions}
                        />
                      </div>

                      {/* 2. Type Column */}
                      <div className="w-24 shrink-0">
                        <span className="block text-xs text-parang-subtle mb-1">Type</span>
                        <div
                          className={`input flex items-center justify-center font-medium ${
                            !row.ingredientId
                              ? "bg-gray-100 text-parang-subtle"
                              : isPrep
                              ? "bg-info-container text-parang-text"
                              : isRaw
                              ? "bg-amber-100 text-amber-900"
                              : "bg-purple-100 text-purple-900"
                          }`}
                        >
                          {row.ingredientId
                            ? isPrep
                              ? "Prep"
                              : isRaw
                              ? "Stock"
                              : "Pack"
                            : "—"}
                        </div>
                      </div>

                      {/* 3. Quantity/Vol/Amount Column */}
                      <div className="w-48 shrink-0">
                        <span className="block text-xs text-parang-subtle mb-1">
                          Quantity/Vol/Amount
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              updateRow(row.rowId, { quantity: e.target.value })
                            }
                            placeholder="0"
                            className="input"
                          />
                          {alternativeUnits.length > 1 ? (
                            <select
                              value={row.inputUnit || picked?.unit || ""}
                              onChange={(e) => updateRow(row.rowId, { inputUnit: e.target.value })}
                              className="input px-1 text-xs text-parang-text font-mono"
                            >
                              {alternativeUnits.map((u) => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-parang-subtle font-mono whitespace-nowrap px-1">
                              {picked?.unit ?? ""}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 4. Cost Column */}
                      <div className="w-24 shrink-0 text-right">
                        <span className="block text-xs text-parang-subtle mb-1">Cost</span>
                        <p
                          className="text-sm font-medium text-parang-text font-mono"
                          title={
                            picked && !rowCost && row.quantity
                              ? "This item has no reference price yet — set Price per Unit on its Stock List source."
                              : undefined
                          }
                        >
                          {rowCost ? formatRupiah(rowCost) : "—"}
                        </p>
                      </div>
                    </div>

                    {/* Calculated Line Info if selected */}
                    {picked && (
                      <div className="flex items-center justify-between text-xs text-parang-subtle px-1 pt-1 border-t border-gray-200/60">
                        <span>
                          {isRaw ? (
                            <>
                              Direct from Stock List: <strong>{baseQuantity} {picked.unit}</strong> @ Rp {Math.round(picked.referenceCost).toLocaleString("id-ID")}/{picked.unit}
                            </>
                          ) : isPrep ? (
                            <>
                              From Prep Items: <strong>{baseQuantity} {picked.unit}</strong> @ Rp {Math.round(picked.referenceCost).toLocaleString("id-ID")}/{picked.unit}
                            </>
                          ) : (
                            <>
                              Repacked Item: <strong>{baseQuantity} pack</strong>
                              {picked.packSize ? ` (${picked.packSize} ${picked.baseUnit}/pack)` : ""} @ Rp {Math.round(picked.referenceCost).toLocaleString("id-ID")}/pack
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
