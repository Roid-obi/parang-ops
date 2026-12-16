import { useState } from "react";
import { OwnerDashboard } from "../../types/ownerDashboard";
import { formatPurchaseDate, formatRupiah } from "../purchases/format";
import { BigNumber, Card } from "./Card";

const SHOWN_AT_FIRST = 5;

const EVENT_LABELS: Record<OwnerDashboard["idleStock"]["items"][number]["sinceEvent"], string> = {
  USED: "Terakhir dipakai",
  RECEIVED: "Masuk",
  RECORDED: "Tercatat sejak",
};

interface IdleStockCardProps {
  idleStock: OwnerDashboard["idleStock"];
  /** False = sales aren't imported up to date, so goods that were sold
   * can still look idle. */
  usageComplete: boolean;
  note: string;
}

export default function IdleStockCard({ idleStock, usageComplete, note }: IdleStockCardProps) {
  const [showAll, setShowAll] = useState(false);
  const { items, total } = idleStock;
  const shown = showAll ? items : items.slice(0, SHOWN_AT_FIRST);

  return (
    <Card title="Persediaan Tidak Bergerak" note={`${note}. Tidak dipakai 30 hari atau lebih.`}>
      {!usageComplete && (
        <p className="mb-3 rounded-md bg-accent-warningBg px-3 py-2 text-sm text-parang-text">
          Data pemakaian belum lengkap. Barang yang sebenarnya terpakai bisa ikut muncul.
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-parang-subtle">Tidak ada barang yang diam.</p>
      ) : (
        <>
          <BigNumber>{formatRupiah(total)}</BigNumber>
          <p className="mt-0.5 text-sm text-parang-subtle">{items.length} barang</p>
          <ul className="mt-2 divide-y divide-parang-divider">
            {shown.map((item) => (
              <li
                key={`${item.itemType}:${item.id}`}
                className="flex items-baseline justify-between gap-4 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block text-parang-text">{item.name}</span>
                  <span className="block text-xs text-parang-subtle">
                    {EVENT_LABELS[item.sinceEvent]} {formatPurchaseDate(item.since)} (
                    {item.idleDays} hari)
                  </span>
                </span>
                <span className="shrink-0 font-mono text-parang-text">
                  {item.value > 0 ? formatRupiah(item.value) : "Belum ada harga"}
                </span>
              </li>
            ))}
          </ul>
          {items.length > SHOWN_AT_FIRST && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="mt-2 min-h-[48px] w-full rounded-md border border-parang-outline px-4 text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              {showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua (${items.length})`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
