import { useCallback, useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import NewPurchaseModal from "../components/NewPurchaseModal";
import { BigNumber, Card, DetailRow, PendingCard } from "../components/ownerDashboard/Card";
import ComplianceList from "../components/ownerDashboard/ComplianceList";
import IdleStockCard from "../components/ownerDashboard/IdleStockCard";
import PriceIncreaseCard from "../components/ownerDashboard/PriceIncreaseCard";
import RankedBars from "../components/ownerDashboard/RankedBars";
import RestockList from "../components/ownerDashboard/RestockList";
import WasteCard from "../components/ownerDashboard/WasteCard";
import { formatRupiah } from "../components/purchases/format";
import { fetchOwnerDashboard } from "../api/ownerDashboard";
import { useRefreshOnShow } from "../context/PageActivityContext";
import { OwnerDashboard } from "../types/ownerDashboard";

const MONTHS_OFFERED = 12;
/** The owner wants a full count every week. */
const OPNAME_MAX_DAYS = 7;
const RESTOCK_SECTION_ID = "daftar-belanja";

/** This month in Jakarta and the ones before it, newest first. */
function recentMonths(): string[] {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: MONTHS_OFFERED }, (_, i) =>
    new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7)
  );
}

function monthLabel(month: string) {
  return new Date(`${month}-01`).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function dateLabel(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/** Dashboard Owner: Pembelian & Persediaan, the admin's work read in one
 * screen. Card order follows the owner's brief. */
export default function OwnerDashboardPage() {
  const [months] = useState(recentMonths);
  const [month, setMonth] = useState(months[0]);
  const [data, setData] = useState<OwnerDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [purchase, setPurchase] = useState<{
    supplierId: string;
    rawIngredientIds: string[];
  } | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await fetchOwnerDashboard(month, signal);
        if (signal?.aborted) return;
        setData(next);
        setError(null);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat Dashboard Owner.");
      }
    },
    [month]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useRefreshOnShow(load);

  // The old month's numbers must not be read under the new month's name.
  const loading = data?.month !== month;

  return (
    <main className="page-main min-w-0 flex-1 animate-fade-in-up">
      <TopBar
        breadcrumb={
          <>
            Home <span className="mx-1">›</span> Dashboard Owner
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-parang-text sm:text-3xl">Dashboard Owner</h1>
          <p className="mt-1 text-sm text-parang-subtle">Pembelian &amp; Persediaan</p>
        </div>
        <label className="w-full sm:w-56">
          <span className="mb-1.5 block text-sm font-medium text-parang-text">Bulan</span>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="input min-h-[48px] bg-white"
          >
            {months.map((option) => (
              <option key={option} value={option}>
                {monthLabel(option)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="mb-5 rounded-md bg-status-lowBg px-4 py-3">
          <p className="text-sm text-status-low">{error}</p>
          <button
            type="button"
            onClick={() => load()}
            className="mt-2 min-h-[48px] rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep"
          >
            Coba lagi
          </button>
        </div>
      )}

      {data && !loading ? (
        <Cards
          data={data}
          onPurchase={(supplierId, rawIngredientIds) =>
            setPurchase({ supplierId, rawIngredientIds })
          }
        />
      ) : (
        !error && <p className="text-sm text-parang-subtle">Memuat {monthLabel(month)}...</p>
      )}

      {purchase && (
        <NewPurchaseModal
          prefill={purchase}
          onClose={() => setPurchase(null)}
          onSaved={() => load()}
        />
      )}
    </main>
  );
}

interface CardsProps {
  data: OwnerDashboard;
  onPurchase: (supplierId: string, rawIngredientIds: string[]) => void;
}

function Cards({ data, onPurchase }: CardsProps) {
  const { purchases, previousPurchases, inventory, lastOpname, restock, compliance } = data;
  const period = monthLabel(data.month);
  const today = `Per hari ini, ${dateLabel(data.asOf)}`;
  const stockDate = {
    NOW: today,
    MONTH_END: `Per akhir ${period}`,
    NOW_NO_HISTORY: `${today}. Nilai akhir ${period} tidak tersimpan`,
  }[data.inventoryBasis];

  const typeTotals = new Map<string, number>();
  for (const { inventoryType, total } of inventory.byCategory) {
    typeTotals.set(inventoryType, (typeTotals.get(inventoryType) ?? 0) + total);
  }
  const outCount = restock.filter((item) => item.tier === "OUT_OF_STOCK").length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Total Pembelian" note={period}>
          {purchases.transactionCount === 0 ? (
            <p className="text-sm text-parang-subtle">Belum ada pembelian yang dicatat.</p>
          ) : (
            <BigNumber>{formatRupiah(purchases.total)}</BigNumber>
          )}
          <dl className="mt-3 divide-y divide-parang-divider">
            {purchases.transactionCount > 0 && (
              <>
                <DetailRow
                  label="Transaksi"
                  value={`${purchases.transactionCount} dalam ${purchases.purchaseDays} hari`}
                />
                {purchases.byInventoryType.map(({ inventoryType, total }) => (
                  <DetailRow key={inventoryType} label={inventoryType} value={formatRupiah(total)} />
                ))}
                <DetailRow
                  label="Belum lunas"
                  value={
                    purchases.unpaid.count > 0
                      ? `${formatRupiah(purchases.unpaid.total)} (${purchases.unpaid.count})`
                      : "Tidak ada"
                  }
                  alert={purchases.unpaid.count > 0}
                />
                {purchases.unrecordedPaymentCount > 0 && (
                  <DetailRow
                    label="Status bayar belum dicatat"
                    value={`${purchases.unrecordedPaymentCount} transaksi`}
                  />
                )}
              </>
            )}
            <DetailRow
              label="Bulan sebelumnya"
              value={
                previousPurchases.transactionCount > 0
                  ? formatRupiah(previousPurchases.total)
                  : "Tidak ada catatan"
              }
            />
          </dl>
        </Card>

        <Card title="Nilai Persediaan" note={stockDate}>
          <BigNumber>{formatRupiah(inventory.value.total)}</BigNumber>
          <dl className="mt-3 divide-y divide-parang-divider">
            {[...typeTotals].map(([type, total]) => (
              <DetailRow key={type} label={type} value={formatRupiah(total)} />
            ))}
            <DetailRow
              label="Stok opname terakhir"
              value={lastOpname ? dateLabel(lastOpname.countedAt) : "Belum pernah lengkap"}
              alert={!lastOpname || lastOpname.daysAgo > OPNAME_MAX_DAYS}
            />
          </dl>
        </Card>

        <Card title="Peringatan Stok" note={today}>
          <BigNumber>{restock.length} barang</BigNumber>
          <dl className="mt-3 divide-y divide-parang-divider">
            <DetailRow label="Habis" value={`${outCount}`} alert={outCount > 0} />
            <DetailRow label="Di bawah minimum" value={`${restock.length - outCount}`} />
          </dl>
          {restock.length > 0 && (
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById(RESTOCK_SECTION_ID)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="mt-3 min-h-[48px] w-full rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep"
            >
              Lihat daftar &amp; buat daftar belanja
            </button>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <PendingCard
          title="Pemakaian Bahan (HPP Aktual)"
          question="Berapa bahan yang benar-benar terpakai?"
          waitingFor="setelah stok opname awal dan akhir bulan"
        />
        <PendingCard
          title="HPP Teoritis vs Aktual"
          question="Ada kebocoran atau tidak?"
          waitingFor="setelah stok opname dan impor penjualan rutin"
        />
        <PendingCard
          title="Food Cost %"
          question="Berapa persen omzet habis untuk bahan?"
          waitingFor="setelah terhubung dengan app Keuangan"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Nilai Persediaan per Kategori" note={stockDate}>
          <RankedBars
            rows={inventory.byCategory.map(({ name, total }) => ({ label: name, total }))}
            emptyText="Tidak ada stok yang bernilai."
          />
        </Card>
        <Card title="Pembelian per Supplier" note={period}>
          <RankedBars
            rows={purchases.bySupplier.map(({ supplier, total }) => ({ label: supplier, total }))}
            emptyText="Belum ada pembelian yang dicatat."
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          id={RESTOCK_SECTION_ID}
          title="Daftar Belanja"
          note="Buka supplier, centang barang, lalu isi form pembelian."
        >
          <RestockList items={restock} onPurchase={onPurchase} />
        </Card>
        <Card
          title="Kepatuhan Laporan Admin"
          note={`Waste, nota, dan pencatatan pembelian: ${period}. Lainnya per hari ini.`}
        >
          <ComplianceList checks={compliance} purchasesByStaff={purchases.byStaff} />
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <PriceIncreaseCard priceIncreases={data.priceIncreases} period={period} />
        <IdleStockCard
          idleStock={data.idleStock}
          usageComplete={
            compliance.find((check) => check.key === "salesImport")?.status === "SESUAI"
          }
          note={today}
        />
        <WasteCard waste={data.waste} purchaseTotal={purchases.total} period={period} />
      </div>
    </div>
  );
}
