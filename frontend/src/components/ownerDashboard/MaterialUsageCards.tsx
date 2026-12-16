import { MaterialUsage } from "../../types/ownerDashboard";
import CapsuleBadge from "../CapsuleBadge";
import { formatPurchaseDate, formatRupiah } from "../purchases/format";
import { formatRupiahDelta } from "../stockOpname/format";
import { BigNumber, Card, DetailRow, PendingCard } from "./Card";

const ACTUAL_TITLE = "Pemakaian Bahan (HPP Aktual)";
const VARIANCE_TITLE = "HPP Teoritis vs Aktual";
/** Allowed gap between actual and theoretical, as a share of revenue. */
const MAX_VARIANCE = 0.02;

function formatPercent(share: number) {
  return `${(share * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-md bg-accent-warningBg px-3 py-2 text-sm text-parang-text">
      {children}
    </p>
  );
}

/** Cards 4 and 5: both cover the time between the same two stock counts. */
export default function MaterialUsageCards({ usage }: { usage: MaterialUsage }) {
  if (!usage.ready) {
    const waitingFor = usage.firstCountedAt
      ? `setelah satu stok opname lengkap lagi, yang pertama ${formatPurchaseDate(usage.firstCountedAt)}`
      : "setelah dua stok opname lengkap";
    return (
      <>
        <PendingCard
          title={ACTUAL_TITLE}
          question="Berapa bahan yang benar-benar terpakai?"
          waitingFor={waitingFor}
        />
        <PendingCard
          title={VARIANCE_TITLE}
          question="Ada kebocoran atau tidak?"
          waitingFor={waitingFor}
        />
      </>
    );
  }

  const { opening, closing, actual } = usage;
  const note = `Antara stok opname ${formatPurchaseDate(opening.countedAt)} dan ${formatPurchaseDate(
    closing.countedAt
  )}`;

  return (
    <>
      <Card title={ACTUAL_TITLE} note={note}>
        <BigNumber>{formatRupiah(actual)}</BigNumber>
        <dl className="mt-3 divide-y divide-parang-divider">
          <DetailRow label="Persediaan awal" value={formatRupiah(opening.value)} />
          <DetailRow label="+ Pembelian" value={formatRupiah(usage.purchases)} />
          <DetailRow label="− Persediaan akhir" value={formatRupiah(closing.value)} />
        </dl>
        {actual < 0 && (
          <Warning>
            Hasilnya minus, padahal pemakaian tidak mungkin minus. Periksa pembelian yang belum
            dicatat atau hitungan stok opname.
          </Warning>
        )}
        {usage.unpricedItemCount > 0 && (
          <Warning>
            {usage.unpricedItemCount} barang yang dihitung belum punya harga, jadi nilainya Rp 0.
          </Warning>
        )}
      </Card>
      <VarianceCard usage={usage} note={note} />
    </>
  );
}

function VarianceCard({
  usage,
  note,
}: {
  usage: Extract<MaterialUsage, { ready: true }>;
  note: string;
}) {
  const { theoretical, actual, daysWithoutImport } = usage;
  if (!theoretical) {
    return (
      <PendingCard
        title={VARIANCE_TITLE}
        question={note}
        waitingFor="belum ada impor penjualan Majoo untuk tanggal ini"
      />
    );
  }

  const variance = actual - theoretical.cost;
  const ofRevenue = theoretical.revenue > 0 ? variance / theoretical.revenue : null;
  const badge =
    ofRevenue === null
      ? null
      : ofRevenue > MAX_VARIANCE
        ? ({ text: "DI ATAS BATAS", tone: "danger" } as const)
        : ofRevenue < -MAX_VARIANCE
          ? ({ text: "PERLU CEK", tone: "warning" } as const)
          : ({ text: "WAJAR", tone: "success" } as const);
  const gaps = [
    daysWithoutImport > 0 && `${daysWithoutImport} hari tanpa impor penjualan`,
    theoretical.unmappedCount > 0 && `${theoretical.unmappedCount} produk belum dipetakan`,
    theoretical.unpricedCount > 0 && `${theoretical.unpricedCount} produk dengan bahan tanpa harga`,
  ].filter(Boolean);

  return (
    <Card title={VARIANCE_TITLE} note={note}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BigNumber>{formatRupiahDelta(variance)}</BigNumber>
        {badge && <CapsuleBadge {...badge} />}
      </div>
      <dl className="mt-3 divide-y divide-parang-divider">
        <DetailRow label="HPP aktual" value={formatRupiah(actual)} />
        <DetailRow label="HPP teoritis (resep)" value={formatRupiah(theoretical.cost)} />
        <DetailRow
          label="Selisih dari teoritis"
          value={theoretical.cost > 0 ? formatPercent(variance / theoretical.cost) : "Belum bisa dihitung"}
        />
        <DetailRow
          label="Selisih dari pendapatan (batas 2%)"
          value={ofRevenue === null ? "Belum ada pendapatan" : formatPercent(ofRevenue)}
          alert={badge?.tone === "danger"}
        />
      </dl>
      {gaps.length > 0 && (
        <Warning>HPP teoritis terlalu kecil karena ada {gaps.join(", ")}.</Warning>
      )}
    </Card>
  );
}
