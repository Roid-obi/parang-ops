import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { fetchPurchaseById, updatePurchaseDetails } from "../../api/purchases";
import {
  PAYMENT_METHOD_LABELS,
  PurchaseDetail,
  PurchasePaymentMethod,
} from "../../types/purchase";
import { useAuth } from "../../context/AuthContext";
import PaymentMethodPicker from "./PaymentMethodPicker";
import PaymentStatusBadge from "./PaymentStatusBadge";
import ReceiptPhotoField from "./ReceiptPhotoField";
import { formatPurchaseDate, formatRupiah } from "./format";

interface PurchaseDetailModalProps {
  purchaseId: string;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * One purchase. Owner and Admin can complete its paperwork (invoice,
 * payment, receipt); items and amounts stay as recorded because they have
 * already moved stock.
 */
export default function PurchaseDetailModal({
  purchaseId,
  onClose,
  onSaved,
}: PurchaseDetailModalProps) {
  const { user } = useAuth();
  const canEdit = user?.role === "OWNER" || user?.role === "ADMIN";

  const [purchase, setPurchase] = useState<PurchaseDetail | null>(null);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [method, setMethod] = useState<PurchasePaymentMethod | "">("");
  const [creditPaid, setCreditPaid] = useState(false);
  const [photo, setPhoto] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchPurchaseById(purchaseId)
      .then((data) => {
        if (!active) return;
        setPurchase(data);
        setInvoiceNo(data.invoiceNo ?? "");
        setMethod(data.paymentMethod ?? "");
        setCreditPaid(data.paymentMethod === "CREDIT" && data.isPaid === true);
        setPhoto(data.receiptPhoto ?? "");
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Gagal memuat pembelian.");
      });
    return () => {
      active = false;
    };
  }, [purchaseId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!purchase) return;
    setSaving(true);
    setError(null);
    try {
      await updatePurchaseDetails(purchase.id, {
        invoiceNo,
        ...(method && { paymentMethod: method }),
        ...(method === "CREDIT" && { isPaid: creditPaid }),
        // Only sent when changed, so a save doesn't re-upload the image.
        ...(photo !== (purchase.receiptPhoto ?? "") && { receiptPhoto: photo }),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 animate-fade-in sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detail pembelian"
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto rounded-lg bg-white shadow-xl animate-scale-in sm:max-h-[90vh]"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-parang-divider bg-white px-4 py-2 sm:px-6">
          <h2 className="text-lg font-semibold text-parang-text">Detail Pembelian</h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-3 flex h-12 w-12 items-center justify-center text-parang-subtle hover:text-parang-text"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-4 py-5 sm:px-6">
          {!purchase && !error && <p className="text-sm text-parang-subtle">Memuat...</p>}

          {purchase && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-parang-text">{purchase.supplier}</p>
                  <p className="text-sm text-parang-subtle">
                    {formatPurchaseDate(purchase.purchasedAt)} · dicatat {purchase.purchasedBy}
                  </p>
                </div>
                <PaymentStatusBadge isPaid={purchase.isPaid} />
              </div>

              <div className="rounded-md border border-parang-divider">
                <ul className="divide-y divide-parang-divider">
                  {purchase.items.map((line) => (
                    <li key={line.id} className="flex justify-between gap-4 px-4 py-3 text-sm">
                      <span className="min-w-0">
                        <span className="block text-parang-text">{line.name}</span>
                        <span className="font-mono text-xs text-parang-subtle">
                          {line.quantity.toLocaleString("id-ID")} {line.unit}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-parang-text">
                        {formatRupiah(line.lineTotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="flex justify-between gap-4 border-t border-parang-divider px-4 py-3 text-sm font-bold text-parang-text">
                  <span>Total</span>
                  <span className="font-mono">{formatRupiah(purchase.totalPrice)}</span>
                </p>
              </div>

              {canEdit ? (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-parang-text">
                      No. Nota
                    </span>
                    <input
                      type="text"
                      value={invoiceNo}
                      maxLength={100}
                      onChange={(e) => setInvoiceNo(e.target.value)}
                      className="input min-h-[48px]"
                    />
                  </label>
                  <PaymentMethodPicker value={method} onChange={setMethod} />
                  {method === "CREDIT" && (
                    <label className="flex min-h-[48px] items-center gap-3 text-sm text-parang-text">
                      <input
                        type="checkbox"
                        checked={creditPaid}
                        onChange={(e) => setCreditPaid(e.target.checked)}
                        className="h-5 w-5"
                      />
                      Utang ini sudah lunas
                    </label>
                  )}
                  <ReceiptPhotoField value={photo} onChange={setPhoto} saved={purchase.receiptPhoto ?? ""} />
                </>
              ) : (
                <>
                  <dl className="space-y-2 text-sm">
                    <ReadOnlyRow label="No. Nota" value={purchase.invoiceNo ?? "Belum diisi"} />
                    <ReadOnlyRow
                      label="Cara Bayar"
                      value={
                        purchase.paymentMethod
                          ? PAYMENT_METHOD_LABELS[purchase.paymentMethod]
                          : "Belum dicatat"
                      }
                    />
                  </dl>
                  {purchase.receiptPhoto && (
                    <img
                      src={purchase.receiptPhoto}
                      alt="Foto nota"
                      className="max-h-96 rounded-md border border-parang-divider object-contain"
                    />
                  )}
                </>
              )}
            </>
          )}

          {error && (
            <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-md border border-parang-outline px-4 text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              Tutup
            </button>
            {purchase && canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="min-h-[48px] rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function ReadOnlyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-parang-subtle">{label}</dt>
      <dd className="text-right font-medium text-parang-text">{value}</dd>
    </div>
  );
}
