import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchManagedPurchases } from "../../api/portal";
import {
  Column,
  DataTable,
  describePeriod,
  DetailDrawer,
  isInPeriod,
  ManagePage,
  Panel,
  PeriodSelect,
  Stat,
  StatGrid,
  StatusFilter,
  usePeriod,
} from "../../components/manage/ManageUi";
import { IntakeDetails, IntakeStatus, isShort } from "../../components/portal/IntakeDetails";
import { ErrorNote, formatDay, LoadingNote } from "../../components/portal/ui";
import { usePortalData } from "../../hooks/usePortal";
import { Intake, Numbered } from "../../types/portal";
import { formatRupiah } from "../../utils/quantity";

type Row = Numbered<Intake>;

const hasShortage = (row: Row) => row.status === "RECEIVED" && row.items.some(isShort);
const needsCheck = (row: Row) => row.status === "RECEIVED" && !row.checkedAt;

const STATUSES: StatusFilter<Row>[] = [
  { value: "waiting", label: "Menunggu penerimaan", matches: (r) => r.status === "WAITING" },
  { value: "received", label: "Diterima", matches: (r) => r.status === "RECEIVED" },
  { value: "short", label: "Diterima dengan selisih", matches: hasShortage },
  { value: "unchecked", label: "Belum diperiksa", matches: needsCheck },
  { value: "cancelled", label: "Dibatalkan", matches: (r) => r.status === "CANCELLED" },
];

const COLUMNS: Column<Row>[] = [
  {
    key: "number",
    label: "No. Transaksi",
    width: "16%",
    render: (r) => <span className="font-mono text-xs">{r.number}</span>,
    sortValue: (r) => r.number,
  },
  {
    key: "date",
    label: "Tanggal",
    width: "9%",
    render: (r) => formatDay(r.purchasedAt),
    sortValue: (r) => `${r.purchasedAt}|${r.createdAt}`,
  },
  { key: "supplier", label: "Supplier", width: "18%", render: (r) => r.supplier, sortValue: (r) => r.supplier },
  {
    key: "by",
    label: "Dicatat oleh",
    width: "14%",
    render: (r) => r.purchasedBy,
    sortValue: (r) => r.purchasedBy,
  },
  {
    key: "items",
    label: "Barang",
    width: "8%",
    align: "right",
    render: (r) => r.items.length,
    sortValue: (r) => r.items.length,
  },
  {
    key: "total",
    label: "Total",
    width: "13%",
    align: "right",
    render: (r) => (r.totalPrice === null ? "-" : formatRupiah(r.totalPrice)),
    sortValue: (r) => r.totalPrice ?? 0,
  },
  { key: "status", label: "Status", width: "22%", render: (r) => <IntakeStatus intake={r} /> },
];

const searchText = (r: Row) => [r.number, r.supplier, r.purchasedBy, r.invoiceNo ?? "", ...r.items.map((i) => i.name)].join(" ");

export default function PurchasingManagement() {
  const { preset, setPreset, period } = usePeriod();
  const { data, error, reload } = usePortalData(() => fetchManagedPurchases(period));
  const [open, setOpen] = useState<Row | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    void reload();
  }, [period, reload]);

  const stats = useMemo(() => {
    const rows = data ?? [];
    const inPeriod = rows.filter((r) => isInPeriod(r.purchasedAt, period));
    const received = inPeriod.filter((r) => r.status === "RECEIVED");
    const waiting = rows.filter((r) => r.status === "WAITING");
    return {
      receivedTotal: received.reduce((sum, r) => sum + (r.totalPrice ?? 0), 0),
      receivedCount: received.length,
      waitingCount: waiting.length,
      waitingTotal: waiting.reduce((sum, r) => sum + (r.totalPrice ?? 0), 0),
      shortCount: received.filter(hasShortage).length,
      uncheckedCount: received.filter(needsCheck).length,
    };
  }, [data, period]);

  return (
    <ManagePage
      title="Pembelian"
      subtitle="Nota yang dicatat tim pembelian dan penerimaannya. Stok bertambah saat barang diterima."
      actions={<PeriodSelect value={preset} onChange={setPreset} />}
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <LoadingNote />}
      {data && (
        <>
          <StatGrid>
            <Stat
              label="Total pembelian diterima"
              value={formatRupiah(stats.receivedTotal)}
              note={`${stats.receivedCount} nota · ${describePeriod(period)}`}
            />
            <Stat
              label="Menunggu penerimaan"
              value={String(stats.waitingCount)}
              note={stats.waitingCount > 0 ? formatRupiah(stats.waitingTotal) : "Semua barang sudah diterima"}
            />
            <Stat
              label="Diterima dengan selisih"
              value={String(stats.shortCount)}
              note="Jumlah datang berbeda dari nota"
              tone={stats.shortCount > 0 ? "warning" : undefined}
            />
            <Stat
              label="Belum diperiksa"
              value={String(stats.uncheckedCount)}
              note="Diperiksa di Pemeriksaan Harian"
              tone={stats.uncheckedCount > 0 ? "warning" : undefined}
            />
          </StatGrid>
          <Panel title="Daftar pembelian" note="Pembelian dalam periode ini, ditambah semua yang masih menunggu penerimaan.">
            <DataTable
              rows={data}
              columns={COLUMNS}
              searchText={searchText}
              searchPlaceholder="Cari nomor, supplier, pencatat, atau barang"
              statuses={STATUSES}
              initialSort={{ key: "date", descending: true }}
              onOpen={setOpen}
              emptyText="Tidak ada pembelian yang sesuai."
            />
          </Panel>
        </>
      )}
      {open && (
        <DetailDrawer title={open.supplier} subtitle={open.number} onClose={close}>
          <IntakeStatus intake={open} />
          <IntakeDetails intake={open} />
        </DetailDrawer>
      )}
    </ManagePage>
  );
}
