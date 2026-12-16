import { useCallback, useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { fetchPurchases } from "../../api/purchases";
import {
  PAYMENT_METHOD_LABELS,
  Purchase,
  PurchaseListResponse,
  PurchaseStatusFilter,
} from "../../types/purchase";
import { useRefreshOnShow } from "../../context/PageActivityContext";
import Pagination from "../Pagination";
import PaymentStatusBadge from "./PaymentStatusBadge";
import PurchaseDetailModal from "./PurchaseDetailModal";
import { formatPurchaseDate, formatRupiah } from "./format";

const PAGE_SIZE = 20;

interface PurchaseHistoryProps {
  search: string;
  /** Changes whenever a purchase was added, to reload the list. */
  refreshKey: number;
}

/** Every recorded purchase, newest first. */
export default function PurchaseHistory({ search, refreshKey }: PurchaseHistoryProps) {
  const [month, setMonth] = useState("");
  const [status, setStatus] = useState<PurchaseStatusFilter>("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PurchaseListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  // A narrower search can have fewer pages than the one being viewed.
  useEffect(() => setPage(1), [search]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await fetchPurchases(
          { search, month, status, page, limit: PAGE_SIZE },
          signal
        );
        if (signal?.aborted) return;
        setData(next);
        setError(null);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat riwayat pembelian.");
      }
    },
    [search, month, status, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  useRefreshOnShow(load);

  const items = data?.items ?? [];
  const total = data?.pagination.total ?? 0;
  const firstShown = (page - 1) * PAGE_SIZE + 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <label className="block min-w-0">
          <span className="mb-1.5 block text-sm font-medium text-parang-text">Bulan</span>
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
            className="input min-h-[48px] bg-white"
          />
        </label>
        <label className="block min-w-0">
          <span className="mb-1.5 block text-sm font-medium text-parang-text">Status</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as PurchaseStatusFilter);
              setPage(1);
            }}
            className="input min-h-[48px] bg-white"
          >
            <option value="">Semua pembelian</option>
            <option value="unpaid">Belum lunas</option>
            <option value="incomplete">Data belum lengkap</option>
          </select>
        </label>
        {(month || status) && (
          <button
            type="button"
            onClick={() => {
              setMonth("");
              setStatus("");
              setPage(1);
            }}
            className="min-h-[48px] px-2 text-sm font-medium text-parang-text hover:underline"
          >
            Hapus filter
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>
      )}
      {!data && !error && <p className="text-sm text-parang-subtle">Memuat riwayat pembelian...</p>}

      {data && (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryCard label="Total Pembelian" value={formatRupiah(data.summary.totalPrice)} />
            <SummaryCard label="Jumlah Transaksi" value={total.toLocaleString("id-ID")} />
            <SummaryCard
              label={`Belum Lunas (${data.summary.unpaidCount} transaksi)`}
              value={formatRupiah(data.summary.unpaidTotal)}
              note={
                data.summary.unrecordedCount > 0
                  ? `${data.summary.unrecordedCount} transaksi lain status bayarnya belum dicatat`
                  : undefined
              }
            />
          </dl>

          {items.length === 0 ? (
            <p className="text-sm text-parang-subtle">Tidak ada pembelian yang cocok.</p>
          ) : (
            <ul className="divide-y divide-parang-divider rounded-lg border border-parang-divider bg-white">
              {items.map((purchase) => (
                <PurchaseRow
                  key={purchase.id}
                  purchase={purchase}
                  onOpen={() => setOpenId(purchase.id)}
                />
              ))}
            </ul>
          )}

          <Pagination
            page={page}
            totalPages={data.pagination.totalPages}
            onChange={setPage}
            summary={`${firstShown}–${firstShown + items.length - 1} dari ${total}`}
          />
        </>
      )}

      {openId && (
        <PurchaseDetailModal
          purchaseId={openId}
          onClose={() => setOpenId(null)}
          onSaved={() => load()}
        />
      )}
    </div>
  );
}

/** Stacks on a phone instead of scrolling sideways like a table would. */
function PurchaseRow({ purchase, onOpen }: { purchase: Purchase; onOpen: () => void }) {
  const [first, ...rest] = purchase.items;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left hover:bg-gray-50 sm:px-5"
      >
        <span className="min-w-0 space-y-0.5">
          <span className="block font-medium text-parang-text">{purchase.supplier}</span>
          <span className="block text-sm text-parang-subtle">
            {first?.name ?? "Tanpa barang"}
            {rest.length > 0 && ` +${rest.length} lainnya`}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-parang-subtle">
            <span>{formatPurchaseDate(purchase.purchasedAt)}</span>
            <span>· {purchase.invoiceNo ? `Nota ${purchase.invoiceNo}` : "No. nota belum diisi"}</span>
            {purchase.paymentMethod && (
              <span>· {PAYMENT_METHOD_LABELS[purchase.paymentMethod]}</span>
            )}
            {purchase.hasReceipt && (
              <ImageIcon className="h-3.5 w-3.5" aria-label="Ada foto nota" />
            )}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="font-mono text-sm font-medium text-parang-text">
            {formatRupiah(purchase.totalPrice)}
          </span>
          <PaymentStatusBadge isPaid={purchase.isPaid} />
        </span>
      </button>
    </li>
  );
}

function SummaryCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-parang-divider bg-white px-4 py-3">
      <dt className="text-xs text-parang-subtle">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-bold text-parang-text">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-parang-subtle">{note}</dd>}
    </div>
  );
}
