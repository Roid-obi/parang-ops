import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { fetchStockOpnameById } from "../../api/stockOpname";
import { StockOpnameDetail } from "../../types/stockOpname";
import { formatRupiah } from "../purchases/format";
import useLockBodyScroll from "../useLockBodyScroll";
import { formatDateTime, formatQuantity, formatRupiahDelta } from "./format";

interface OpnameDetailModalProps {
  opnameId: string;
  onClose: () => void;
}

export default function OpnameDetailModal({ opnameId, onClose }: OpnameDetailModalProps) {
  useLockBodyScroll();
  const [opname, setOpname] = useState<StockOpnameDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchStockOpnameById(opnameId)
      .then((data) => active && setOpname(data))
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : "Gagal memuat stok opname.")
      );
    return () => {
      active = false;
    };
  }, [opnameId]);

  const items = opname?.items ?? [];
  const differences = items
    .filter((item) => item.countedQty !== item.systemQty)
    .sort((a, b) => Math.abs(b.valueDelta) - Math.abs(a.valueDelta));
  const unpricedCount = items.filter((item) => !item.hasPrice).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detail stok opname"
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-parang-divider px-4 py-2 sm:px-6">
          <h2 className="text-lg font-semibold text-parang-text">Detail Stok Opname</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-3 flex h-12 w-12 items-center justify-center text-parang-subtle hover:text-parang-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {error && <p className="text-sm text-status-low">{error}</p>}
          {!opname && !error && <p className="text-sm text-parang-subtle">Memuat...</p>}
          {opname && (
            <>
              <p className="text-sm text-parang-subtle">
                {formatDateTime(opname.countedAt)} · {opname.countedBy} ·{" "}
                {opname.isComplete ? "Lengkap" : "Sebagian"}, {opname.itemCount} barang
              </p>
              {opname.note && <p className="text-sm text-parang-text">{opname.note}</p>}
              <dl className="divide-y divide-parang-divider text-sm">
                <ValueRow label="Nilai sebelum" value={formatRupiah(opname.valueBefore)} />
                <ValueRow
                  label="Selisih"
                  value={formatRupiahDelta(opname.valueAfter - opname.valueBefore)}
                />
                <ValueRow label="Nilai sesudah" value={formatRupiah(opname.valueAfter)} />
              </dl>
              {unpricedCount > 0 && (
                <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">
                  {unpricedCount} barang belum punya harga, jadi nilainya dihitung Rp 0.
                </p>
              )}
              {differences.length === 0 ? (
                <p className="text-sm text-parang-text">Semua hitungan cocok dengan sistem.</p>
              ) : (
                <ul className="divide-y divide-parang-divider rounded-md border border-parang-divider">
                  {differences.map((item) => (
                    <li key={item.id} className="flex justify-between gap-4 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block text-parang-text">{item.name}</span>
                        <span className="font-mono text-xs text-parang-subtle">
                          {formatQuantity(item.systemQty)} → {formatQuantity(item.countedQty)}{" "}
                          {item.unit}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-parang-text">
                        {item.hasPrice ? formatRupiahDelta(item.valueDelta) : "Belum ada harga"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ValueRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-parang-subtle">{label}</dt>
      <dd className="font-mono font-medium text-parang-text">{value}</dd>
    </div>
  );
}
