import { PAYMENT_METHOD_LABELS, PurchasePaymentMethod } from "../../types/purchase";

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PurchasePaymentMethod[];

interface PaymentMethodPickerProps {
  value: PurchasePaymentMethod | "";
  onChange: (method: PurchasePaymentMethod) => void;
}

export default function PaymentMethodPicker({ value, onChange }: PaymentMethodPickerProps) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-parang-text">
        Cara Bayar<span className="text-status-low"> *</span>
      </p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Cara bayar">
        {METHODS.map((method) => (
          <button
            key={method}
            type="button"
            aria-pressed={value === method}
            onClick={() => onChange(method)}
            className={`min-h-[48px] rounded-md border px-2 text-sm font-medium ${
              value === method
                ? "border-accent-primary bg-accent-primary text-white"
                : "border-parang-outline bg-white text-parang-text hover:bg-gray-50"
            }`}
          >
            {PAYMENT_METHOD_LABELS[method]}
          </button>
        ))}
      </div>
    </div>
  );
}
