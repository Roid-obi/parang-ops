import { useEffect, useMemo, useRef, useState } from "react";
import { X, Search } from "lucide-react";
import {
  NewTransactionForm,
  PaymentMethod,
  TRANSACTION_CATEGORY_LABELS,
  TransactionCategory,
  Transaction,
} from "../types/transaction";
import { Menu } from "../types/menu";
import { WASTE_REASON_OPTIONS, WasteReason } from "../types/waste";
import { fetchAllMenus } from "../api/menus";
import { createTransaction } from "../api/transactions";

const CATEGORY_OPTIONS = Object.entries(TRANSACTION_CATEGORY_LABELS) as [
  TransactionCategory,
  string
][];

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "QRIS", label: "QRIS (ShopeePay/Gopay)" },
  { value: "CASH", label: "Cash (In-Hand)" },
  { value: "EDC", label: "EDC (BCA/Mandiri)" },
];

const NOTES_PLACEHOLDER: Record<TransactionCategory | "", string> = {
  "": "e.g. Calibration machine morning shift 1",
  SALE: "e.g. Offline sale during POS downtime",
  CALIBRATION: "e.g. Calibration machine morning shift 1",
  INTERNAL: "e.g. Complimentary drink for owner's guest",
  WASTE: "e.g. Spilled milk during rush hour",
};

const EMPTY_FORM: NewTransactionForm = {
  category: "",
  menuId: "",
  quantity: "1",
  price: "",
  paymentMethod: "",
  wasteReason: "",
  notes: "",
};

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

interface AddManualTransactionModalProps {
  onClose: () => void;
  onSaved: (transaction: Transaction) => void;
}

export default function AddManualTransactionModal({
  onClose,
  onSaved,
}: AddManualTransactionModalProps) {
  const [form, setForm] = useState<NewTransactionForm>(EMPTY_FORM);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [productQuery, setProductQuery] = useState("");
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const productFieldRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (productFieldRef.current && !productFieldRef.current.contains(e.target as Node)) {
        setProductDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    fetchAllMenus()
      .then(setMenus)
      .catch(() => setError("Failed to load menu items."));
  }, []);

  const selectedMenu = useMemo(
    () => menus.find((m) => m.id === form.menuId) ?? null,
    [menus, form.menuId]
  );

  const filteredMenus = useMemo(() => {
    if (!productQuery) return menus;
    const q = productQuery.toLowerCase();
    return menus.filter((m) => m.menuName.toLowerCase().includes(q));
  }, [menus, productQuery]);

  const isSale = form.category === "SALE";
  const isWaste = form.category === "WASTE";
  const noteRequired = isWaste && form.wasteReason === "OTHER";
  // Internal Consumption still records its real retail value — only
  // Calibration and Waste are genuinely valueless (no one received
  // anything from a test run or spillage). Every revenue/Net Income
  // dashboard query already filters strictly to category="SALE" on
  // the backend, so allowing this doesn't inflate real sales figures.
  const carriesRealPrice = isSale || form.category === "INTERNAL";

  // Live estimate of ingredient cost this transaction will consume,
  // so the person can see the impact before saving.
  const estimatedCogs = useMemo(() => {
    if (!selectedMenu || !form.quantity) return 0;
    return selectedMenu.totalCogs * Number(form.quantity);
  }, [selectedMenu, form.quantity]);

  function updateField<K extends keyof NewTransactionForm>(
    key: K,
    value: NewTransactionForm[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function selectMenu(menu: Menu) {
    updateField("menuId", menu.id);
    setProductQuery(menu.menuName);
    setProductDropdownOpen(false);
    // Default the price to the menu's listed selling price * quantity
    // for SALE/INTERNAL, as a starting point the person can still
    // override (e.g. for a bulk discount, or a partially-comped item).
    if (carriesRealPrice) {
      updateField("price", String(menu.sellingPrice * Number(form.quantity || 1)));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!form.category) {
      setError("Please select a transaction category.");
      return;
    }
    if (!form.menuId) {
      setError("Please select a product.");
      return;
    }
    if (!form.quantity || Number(form.quantity) <= 0) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (isSale && !form.paymentMethod) {
      setError("Please select a payment method for a manual sale.");
      return;
    }

    if (isWaste && !form.wasteReason) {
      setError("Pilih alasan waste.");
      return;
    }
    if (noteRequired && !form.notes.trim()) {
      setError("Alasan Lainnya wajib disertai catatan.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = await createTransaction(form);
      onSaved(saved);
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
        {/* Header */}
        <div className="flex items-start justify-between px-4 sm:px-6 py-5 border-b border-parang-divider sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">
              Add Manual Transaction
            </h2>
            <p className="text-sm text-parang-subtle mt-1">
              Log offline sales, calibrations, or waste manually to keep
              real-time inventory and COGS ratio accurate
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Transaction Category" required>
              <select
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value as TransactionCategory | "";
                  updateField("category", category);
                  // Only SALE ever has a payment method.
                  if (category !== "SALE") {
                    updateField("paymentMethod", "");
                  }
                  // Only Calibration/Waste are genuinely valueless —
                  // SALE and INTERNAL both keep/get a real price.
                  if (category !== "SALE" && category !== "INTERNAL") {
                    updateField("price", "");
                  } else if (!form.price && selectedMenu) {
                    updateField(
                      "price",
                      String(selectedMenu.sellingPrice * Number(form.quantity || 1))
                    );
                  }
                }}
                className="input"
              >
                <option value="">Select Category</option>
                {CATEGORY_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Select Product" required>
              <div className="relative" ref={productFieldRef}>
                <div className="flex items-center gap-2 w-full rounded-md border border-gray-200 px-3 py-2 focus-within:ring-2 focus-within:ring-gray-900/10 focus-within:border-gray-400">
                  <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                  <input
                    type="text"
                    value={productQuery}
                    onChange={(e) => {
                      setProductQuery(e.target.value);
                      setProductDropdownOpen(true);
                      if (form.menuId) updateField("menuId", "");
                    }}
                    onFocus={() => setProductDropdownOpen(true)}
                    placeholder="Search menu item..."
                    className="w-full text-sm outline-none bg-transparent"
                  />
                </div>
                {productDropdownOpen && filteredMenus.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-parang-outline/40 rounded-lg shadow-lg z-20">
                    {filteredMenus.map((menu) => (
                      <button
                        key={menu.id}
                        type="button"
                        onClick={() => selectMenu(menu)}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm text-left hover:bg-gray-50"
                      >
                        <span className="text-parang-text">{menu.menuName}</span>
                        <span className="text-xs text-parang-subtle font-mono">
                          {formatRupiah(menu.sellingPrice)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Quantity">
              <input
                type="number"
                min="1"
                step="1"
                value={form.quantity}
                onChange={(e) => {
                  updateField("quantity", e.target.value);
                  if (carriesRealPrice && selectedMenu) {
                    updateField(
                      "price",
                      String(selectedMenu.sellingPrice * (Number(e.target.value) || 0))
                    );
                  }
                }}
                placeholder="1"
                className="input"
              />
            </Field>
            <Field label="Price (Rp)">
              <div
                className={`flex items-center gap-2 w-full rounded-md border px-3 py-2 ${
                  carriesRealPrice
                    ? "border-gray-200 focus-within:ring-2 focus-within:ring-gray-900/10 focus-within:border-gray-400"
                    : "border-gray-100 bg-gray-50"
                }`}
              >
                <span className="text-parang-subtle text-sm">Rp</span>
                <input
                  type="number"
                  min="0"
                  disabled={!carriesRealPrice}
                  value={carriesRealPrice ? form.price : "0"}
                  onChange={(e) => updateField("price", e.target.value)}
                  placeholder="0"
                  className="w-full text-sm outline-none bg-transparent disabled:text-parang-subtle disabled:cursor-not-allowed"
                />
              </div>
              {carriesRealPrice && form.category === "INTERNAL" && (
                <span className="block text-xs text-parang-subtle mt-1">
                  Recorded for an accurate history — not counted as sales revenue on the
                  dashboard.
                </span>
              )}
              {!carriesRealPrice && form.category && (
                <span className="block text-xs text-parang-subtle mt-1">
                  Revenue is always Rp 0 for {TRANSACTION_CATEGORY_LABELS[form.category as TransactionCategory]}.
                </span>
              )}
            </Field>
          </div>

          {isSale && (
            <Field label="Payment Method" required>
              <select
                value={form.paymentMethod}
                onChange={(e) =>
                  updateField("paymentMethod", e.target.value as PaymentMethod | "")
                }
                className="input"
              >
                <option value="">Select payment method</option>
                {PAYMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {isWaste && (
            <Field label="Alasan Waste" required>
              <select
                value={form.wasteReason}
                onChange={(e) => updateField("wasteReason", e.target.value as WasteReason | "")}
                className="input"
              >
                <option value="">Pilih alasan</option>
                {WASTE_REASON_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Notes / Remarks" required={noteRequired}>
            <textarea
              value={form.notes}
              onChange={(e) => updateField("notes", e.target.value)}
              placeholder={NOTES_PLACEHOLDER[form.category]}
              rows={4}
              className="input resize-none"
            />
          </Field>

          {selectedMenu && Number(form.quantity) > 0 && (
            <p className="text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              Estimated ingredient cost (COGS) for this transaction:{" "}
              <span className="font-semibold text-parang-text">
                {formatRupiah(estimatedCogs)}
              </span>
            </p>
          )}

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-parang-divider -mx-6 px-4 sm:px-6 pb-1 bg-gray-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Transaction"}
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
