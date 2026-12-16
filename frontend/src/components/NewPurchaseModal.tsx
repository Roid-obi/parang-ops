import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, X, Plus, Trash2 } from "lucide-react";
import { NewPurchaseForm, NewPurchaseLineForm } from "../types/purchase";
import { RawIngredient } from "../types/ingredient";
import { Supplier } from "../types/supplier";
import { fetchAllIngredients } from "../api/ingredients";
import { fetchAllSuppliers } from "../api/suppliers";
import { createPurchase } from "../api/purchases";
import { useAuth } from "../context/AuthContext";
import Combobox from "./Combobox";
import CurrencyInput from "./CurrencyInput";
import PaymentMethodPicker from "./purchases/PaymentMethodPicker";
import PaymentStatusBadge from "./purchases/PaymentStatusBadge";
import ReceiptPhotoField from "./purchases/ReceiptPhotoField";

const EMPTY_LINE: NewPurchaseLineForm = { rawIngredientId: "", quantity: "", pricePerUnit: "" };

const EMPTY_FORM: NewPurchaseForm = {
  supplierId: "",
  purchasedBy: "",
  purchasedAt: "",
  invoiceNo: "",
  paymentMethod: "",
  receiptPhoto: "",
  items: [EMPTY_LINE],
};

/** Today on this device, as an <input type="date"> value. */
function todayInputValue() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** How many Base Units make up one Purchase Unit for this item — the
 * `weightPerPack` factor Add New Stock always collects. Everything the
 * user types in this modal is denominated in Purchase Units, but
 * `stok`/`hargaBeli` (and therefore Repacked Stock, Prep Log, and
 * Product COGS) are always in Base Units, so every line is converted
 * through this before being sent. Falls back to 1 for legacy rows
 * saved before Base Unit became mandatory — those effectively already
 * plan in their own base unit. */
function baseUnitsPerPurchaseUnit(ingredient?: RawIngredient): number {
  const factor = Number(ingredient?.weightPerPack) || 0;
  return factor > 0 ? factor : 1;
}

function purchaseUnitOf(ingredient?: RawIngredient): string {
  return ingredient?.planningUnit || ingredient?.satuan || "unit";
}

interface NewPurchaseModalProps {
  onClose: () => void;
  onSaved: () => void;
  /** Optional back arrow — shown when opened from a "choose purchase
   * type" step, matching the reference's back-chevron header. */
  onBack?: () => void;
  /**
   * Opens the modal with the supplier chosen and one line per given
   * Stock List item — how the Dashboard's Low Stock Watchlist and
   * Dashboard Owner's shopping list hand off. Only the supplier and
   * items are filled: Qty is what the person is actually here to decide,
   * and Price still auto-fills from the item's Stock List reference
   * exactly as it does when picked by hand.
   */
  prefill?: { supplierId: string; rawIngredientIds: string[] };
}

/**
 * Stock Purchase's "New Purchase" modal.
 *
 * The flow is supplier-first: pick the Supplier (Master Data ›
 * Suppliers), and the Item dropdown then only offers the Stock List
 * items actually linked to that supplier — there is deliberately no
 * way to buy an item from a supplier that doesn't supply it. Qty and
 * Price are both denominated in that item's own Purchase Unit (as set
 * on Stock List), auto-filled from its Stock List record and converted
 * to Base Units on submit.
 */
export default function NewPurchaseModal({
  onClose,
  onSaved,
  onBack,
  prefill,
}: NewPurchaseModalProps) {
  const { staff } = useAuth();
  const [ingredients, setIngredients] = useState<RawIngredient[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  // Purchased By is auto-filled from whoever is logged in (see
  // AuthContext) — no manual picker, since the person recording a
  // purchase IS the logged-in user. App.tsx's login gate guarantees
  // `staff` is non-null before any page (this modal included) renders.
  const [form, setForm] = useState<NewPurchaseForm>(() => ({
    ...EMPTY_FORM,
    purchasedBy: staff?.nickname ?? "",
    purchasedAt: todayInputValue(),
  }));
  const { supplierId } = form;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAllIngredients()
      .then(setIngredients)
      .catch((err) => console.error("Failed to load ingredients:", err));
    fetchAllSuppliers()
      .then(setSuppliers)
      .catch((err) => console.error("Failed to load suppliers:", err));
  }, []);

  /* Prefill has to wait for BOTH lists: the supplier drives which items
   * the Item control will even offer, so seeding the lines before the
   * ingredient list has arrived would leave the combobox showing a raw
   * id. Runs once — after that the form belongs to the user. */
  const prefilled = useRef(false);
  useEffect(() => {
    if (!prefill || prefilled.current) return;
    const supplier = suppliers.find((s) => s.id === prefill.supplierId);
    const picked = ingredients.filter((i) => prefill.rawIngredientIds.includes(i.id));
    if (!supplier || picked.length === 0) return;

    prefilled.current = true;
    setForm((prev) => ({
      ...prev,
      supplierId: supplier.id,
      items: picked.map((ingredient) => ({
        rawIngredientId: ingredient.id,
        quantity: "",
        // Same auto-fill updateItem applies when an item is picked by
        // hand — the Stock List reference price, per Purchase Unit.
        pricePerUnit: ingredient.pricePerUnit ? String(ingredient.pricePerUnit) : "",
      })),
    }));
  }, [prefill, ingredients, suppliers]);

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: s.supplierName,
        meta: `${s.totalItems} item${s.totalItems === 1 ? "" : "s"} supplied`,
      })),
    [suppliers]
  );

  // Only the Stock List items actually linked to the chosen supplier —
  // per spec, no dropdown option may exist outside what that supplier
  // supplies. Empty until a supplier is picked, which is why the Item
  // control stays disabled up to that point.
  const supplierItems = useMemo(
    () =>
      supplierId
        ? ingredients.filter((i) => i.supplierLinks?.some((l) => l.supplier.id === supplierId))
        : [],
    [ingredients, supplierId]
  );

  const itemOptions = useMemo(
    () =>
      supplierItems.map((i) => ({
        value: i.id,
        label: i.namaBahan,
        meta: `${i.stok} ${i.satuan} on hand`,
      })),
    [supplierItems]
  );

  const ingredientById = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  function selectSupplier(id: string) {
    // Whatever was picked before belonged to the previous supplier's
    // catalogue, so it can't carry over.
    setForm((prev) => ({
      ...prev,
      supplierId: id,
      items: [EMPTY_LINE],
    }));
  }

  function updateItem(index: number, patch: Partial<NewPurchaseLineForm>) {
    setForm((prev) => {
      let items = prev.items.map((item, i) => (i === index ? { ...item, ...patch } : item));

      if (patch.rawIngredientId !== undefined) {
        const ing = ingredients.find((i) => i.id === patch.rawIngredientId);
        // Price auto-fills from the item's Stock List reference price,
        // which is already denominated per Purchase Unit — the same
        // unit this field asks for. Still editable: the price actually
        // paid on this purchase can differ, and the note under the
        // input keeps the Stock List figure visible when it does.
        items = items.map((item, i) =>
          i === index
            ? { ...item, pricePerUnit: ing?.pricePerUnit ? String(ing.pricePerUnit) : "" }
            : item
        );
      }

      return { ...prev, items };
    });
  }

  function addItem() {
    setForm((prev) => ({ ...prev, items: [...prev.items, EMPTY_LINE] }));
  }

  function removeItem(index: number) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== index) : prev.items,
    }));
  }

  const totalPrice = form.items.reduce(
    (sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.pricePerUnit) || 0),
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierId) {
      setError("Select a supplier first — the item list is built from what they supply.");
      return;
    }
    if (!form.purchasedBy) {
      setError("Akun yang login tidak terbaca. Keluar lalu login lagi.");
      return;
    }
    if (form.items.some((i) => !i.rawIngredientId || !i.quantity || Number(i.quantity) <= 0)) {
      setError("Every item needs a selected item and a quantity greater than 0.");
      return;
    }
    if (!form.paymentMethod) {
      setError("Pilih cara bayar: Tunai, Transfer, atau Utang.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // Purchase Unit -> Base Unit. The line total (qty × price) is
      // unchanged by this conversion; only the denomination moves, so
      // applyPurchase's weighted-average cost basis stays correct.
      const payload: NewPurchaseForm = {
        ...form,
        items: form.items.map((line) => {
          const factor = baseUnitsPerPurchaseUnit(ingredientById.get(line.rawIngredientId));
          return {
            ...line,
            quantity: String((Number(line.quantity) || 0) * factor),
            pricePerUnit: String((Number(line.pricePerUnit) || 0) / factor),
          };
        }),
      };
      await createPurchase(payload);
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
      <div className="bg-white rounded-lg shadow-xl w-full max-w-xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" onClick={onBack} className="text-parang-subtle hover:text-parang-text">
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h2 className="text-lg font-semibold text-parang-text">New Purchase</h2>
          </div>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
          {/* Supplier comes FIRST — everything below is scoped to it. */}
          <Field
            label="Supplier"
            required
            hint="From Master Data › Suppliers. The item list below only shows what this supplier supplies."
          >
            <Combobox
              options={supplierOptions}
              value={supplierId}
              onChange={selectSupplier}
              placeholder="Select supplier"
              emptyMessage="No suppliers match"
            />
          </Field>

          <div>
            <p className="text-sm font-semibold text-parang-text mb-3 pb-2 border-b border-parang-divider">
              Items Purchased
            </p>

            {supplierId && supplierItems.length === 0 ? (
              <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
                This supplier has no Stock List items linked yet — link them from Master Data ›
                Suppliers first.
              </p>
            ) : (
              <>
                <div className="space-y-3">
                  {form.items.map((item, index) => {
                    const ing = ingredientById.get(item.rawIngredientId);
                    const purchaseUnit = purchaseUnitOf(ing);
                    const factor = baseUnitsPerPurchaseUnit(ing);
                    const baseQty = (Number(item.quantity) || 0) * factor;
                    return (
                      <div key={index} className="space-y-1">
                        <div className="grid grid-cols-[1fr_1fr_auto] [&>*:first-child]:col-span-3 sm:grid-cols-[1fr_110px_130px_auto] sm:[&>*:first-child]:col-span-1 gap-2 items-end">
                          <Field label={index === 0 ? "Item" : undefined}>
                            <Combobox
                              options={itemOptions}
                              value={item.rawIngredientId}
                              onChange={(v) => updateItem(index, { rawIngredientId: v })}
                              placeholder={
                                supplierId ? "Select item" : "Select a supplier first"
                              }
                              emptyMessage="No items from this supplier match"
                            />
                          </Field>
                          <Field label={index === 0 ? "Qty" : undefined}>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={item.quantity}
                                disabled={!supplierId}
                                onChange={(e) => updateItem(index, { quantity: e.target.value })}
                                placeholder="0"
                                className="input disabled:bg-gray-50"
                              />
                              <span
                                className="text-xs text-parang-subtle whitespace-nowrap"
                                title="Purchase Unit, from this item's Stock List record"
                              >
                                {ing ? purchaseUnit : "—"}
                              </span>
                            </div>
                          </Field>
                          <Field
                            label={index === 0 ? `Price/${ing ? purchaseUnit : "Unit"}` : undefined}
                          >
                            <CurrencyInput
                              value={item.pricePerUnit}
                              onChange={(raw) => updateItem(index, { pricePerUnit: raw })}
                              placeholder="0"
                            />
                          </Field>
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            className="text-status-error hover:bg-status-lowBg rounded-md p-2"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {ing && (
                          <StockListPriceNote
                            enteredPrice={item.pricePerUnit}
                            referencePrice={ing.pricePerUnit}
                            purchaseUnit={purchaseUnit}
                          />
                        )}

                        {ing && baseQty > 0 && factor !== 1 && (
                          <p className="text-xs text-parang-subtle">
                            Adds {baseQty.toLocaleString("id-ID")} {ing.satuan} to Actual Stock (1{" "}
                            {purchaseUnit} = {factor} {ing.satuan}).
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={addItem}
                  disabled={!supplierId}
                  className="flex items-center gap-2 text-sm font-medium text-parang-text mt-3 hover:underline disabled:opacity-40 disabled:no-underline"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Item
                </button>
              </>
            )}
          </div>

          <Field label="Total Price (Auto)">
            <input
              type="text"
              readOnly
              value={`Rp ${totalPrice.toLocaleString("id-ID")}`}
              className="input bg-info-container text-parang-text"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Purchased By (Auto)" hint="Dari akun yang sedang login.">
              <input
                type="text"
                readOnly
                value={staff ? `${staff.nickname} (${staff.fullName})` : ""}
                className="input bg-info-container text-parang-text"
              />
            </Field>
            <Field label="Date Purchased">
              <input
                type="date"
                required
                max={todayInputValue()}
                value={form.purchasedAt}
                onChange={(e) => setForm((p) => ({ ...p, purchasedAt: e.target.value }))}
                className="input"
              />
            </Field>
          </div>

          <Field label="No. Nota" hint="Boleh dikosongkan dan dilengkapi nanti.">
            <input
              type="text"
              value={form.invoiceNo}
              maxLength={100}
              onChange={(e) => setForm((p) => ({ ...p, invoiceNo: e.target.value }))}
              className="input min-h-[48px]"
            />
          </Field>

          <PaymentMethodPicker
            value={form.paymentMethod}
            onChange={(paymentMethod) => setForm((p) => ({ ...p, paymentMethod }))}
          />
          {form.paymentMethod && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-parang-subtle">
              Status: <PaymentStatusBadge isPaid={form.paymentMethod !== "CREDIT"} />
              {form.paymentMethod === "CREDIT" &&
                "Setelah dibayar, tandai lunas di Riwayat Pembelian."}
            </p>
          )}

          <ReceiptPhotoField
            value={form.receiptPhoto}
            onChange={(receiptPhoto) => setForm((p) => ({ ...p, receiptPhoto }))}
          />

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save"}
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
  label?: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      {label && (
        <span className="block text-sm font-medium text-parang-text mb-1.5">
          {label}
          {required && <span className="text-status-low"> *</span>}
        </span>
      )}
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}

/**
 * Keeps the Stock List price visible under the Price input the moment
 * the user edits it away from the auto-filled value — so a different
 * price paid is always a deliberate choice, not a silent overwrite of
 * what was planned. Stays hidden while the field still matches Stock
 * List (nothing to compare) and when Stock List has no reference price
 * for this item yet.
 */
function StockListPriceNote({
  enteredPrice,
  referencePrice,
  purchaseUnit,
}: {
  enteredPrice: string;
  referencePrice?: number | null;
  purchaseUnit: string;
}) {
  if (!referencePrice || referencePrice <= 0) return null;
  const entered = Number(enteredPrice);
  if (!entered || entered === referencePrice) return null;

  const percentDiff = Math.round((entered / referencePrice - 1) * 100);
  const direction = percentDiff > 0 ? "higher" : "lower";

  return (
    <p className="text-xs text-parang-subtle">
      Stock List price:{" "}
      <span className="font-mono text-parang-text">
        {formatRupiah(referencePrice)}/{purchaseUnit}
      </span>
      {percentDiff !== 0 && ` — you entered ${Math.abs(percentDiff)}% ${direction}.`}
    </p>
  );
}
