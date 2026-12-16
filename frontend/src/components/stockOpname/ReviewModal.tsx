import { useState } from "react";
import { CountableItem } from "../../types/stockOpname";
import useLockBodyScroll from "../useLockBodyScroll";
import { itemKey } from "./countDraft";
import { formatQuantity, formatQuantityDelta } from "./format";

interface ReviewModalProps {
  counted: { item: CountableItem; quantity: number }[];
  uncountedCount: number;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (note: string) => void;
}

/** Last look before system stock is replaced by the count. */
export default function ReviewModal({
  counted,
  uncountedCount,
  saving,
  error,
  onCancel,
  onSave,
}: ReviewModalProps) {
  useLockBodyScroll();
  const [note, setNote] = useState("");
  const differences = counted.filter(({ item, quantity }) => quantity !== item.stock);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Periksa hasil hitungan"
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
      >
        <h2 className="border-b border-parang-divider px-4 py-4 text-lg font-semibold text-parang-text sm:px-6">
          Periksa hasil hitungan
        </h2>
        <div className="space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <p className="text-sm text-parang-text">
            {counted.length} barang dihitung, {differences.length} berbeda dari sistem. Setelah
            disimpan, stok di sistem diganti dengan hasil hitungan.
          </p>
          {uncountedCount > 0 && (
            <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">
              {uncountedCount} barang belum dihitung. Stoknya tidak diubah, dan opname ini dicatat{" "}
              <strong>Sebagian</strong>, jadi belum dianggap stok opname lengkap.
            </p>
          )}
          {differences.length > 0 && (
            <ul className="divide-y divide-parang-divider rounded-md border border-parang-divider">
              {differences.map(({ item, quantity }) => (
                <li key={itemKey(item)} className="flex justify-between gap-4 px-3 py-2 text-sm">
                  <span className="min-w-0 text-parang-text">{item.name}</span>
                  <span className="shrink-0 text-right font-mono text-parang-text">
                    {formatQuantity(item.stock)} → {formatQuantity(quantity)} {item.unit}
                    <span className="block text-xs text-status-low">
                      {formatQuantityDelta(quantity - item.stock)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-parang-text">
              Catatan (opsional)
            </span>
            <input
              type="text"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              className="input min-h-[48px]"
            />
          </label>
          {error && (
            <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-parang-divider px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="min-h-[48px] rounded-md border border-parang-outline px-4 text-sm font-medium text-parang-text hover:bg-gray-50"
          >
            Kembali
          </button>
          <button
            type="button"
            onClick={() => onSave(note)}
            disabled={saving}
            className="min-h-[48px] rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan stok opname"}
          </button>
        </div>
      </div>
    </div>
  );
}
