import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchManagedJobs } from "../../api/portal";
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
import { JobDetails, JobStatus, plannedText } from "../../components/portal/JobDetails";
import { ErrorNote, formatDay, LoadingNote } from "../../components/portal/ui";
import { usePortalData } from "../../hooks/usePortal";
import { Job, JobInput, JobType, Numbered } from "../../types/portal";
import { formatQuantity } from "../../utils/quantity";

type Row = Numbered<Job>;

const TIME = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

const isDone = (row: Row) => row.status === "DONE" && (row.actualOutput ?? 0) > 0;
const hasFindings = (row: Row) => row.status === "DONE" && row.flags.length > 0;

const STATUSES: StatusFilter<Row>[] = [
  { value: "running", label: "Dalam proses", matches: (r) => r.status === "IN_PROGRESS" },
  { value: "done", label: "Selesai", matches: (r) => r.status === "DONE" },
  { value: "findings", label: "Selesai dengan temuan", matches: hasFindings },
  { value: "unchecked", label: "Belum diperiksa", matches: (r) => r.status === "DONE" && !r.checkedAt },
  { value: "cancelled", label: "Dibatalkan", matches: (r) => r.status === "CANCELLED" },
];

/** Actual against standard, e.g. "-9,0%"; blank while running. */
function variance(row: Row): number | null {
  if (row.status !== "DONE" || row.standardOutput <= 0) return null;
  return ((row.actualOutput ?? 0) / row.standardOutput - 1) * 100;
}

const formatPercent = (value: number) =>
  `${value > 0 ? "+" : ""}${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;

function Amount({ value, unit }: { value: number; unit: string }) {
  return (
    <span className="tabular-nums">
      {formatQuantity(value)} <span className="text-xs text-parang-muted">{unit}</span>
    </span>
  );
}

const COLUMNS: Column<Row>[] = [
  {
    key: "number",
    label: "No. Transaksi",
    width: "16%",
    render: (r) => <span className="font-mono text-xs">{r.number}</span>,
    sortValue: (r) => r.number,
  },
  {
    key: "started",
    label: "Mulai",
    width: "12%",
    render: (r) => `${formatDay(r.startedAt)} ${TIME.format(new Date(r.startedAt))}`,
    sortValue: (r) => r.startedAt,
  },
  { key: "name", label: "Item", width: "14%", render: (r) => r.name, sortValue: (r) => r.name },
  {
    key: "operator",
    label: "Petugas",
    width: "11%",
    render: (r) => r.operatorName,
    sortValue: (r) => r.operatorName,
  },
  {
    key: "target",
    label: "Target",
    width: "11%",
    align: "right",
    render: (r) => <Amount value={r.standardOutput} unit={r.outputUnit} />,
    sortValue: (r) => r.standardOutput,
  },
  {
    key: "output",
    label: "Hasil",
    width: "11%",
    align: "right",
    render: (r) => (r.status === "DONE" ? <Amount value={r.actualOutput ?? 0} unit={r.outputUnit} /> : "-"),
    sortValue: (r) => r.actualOutput ?? -1,
  },
  {
    key: "variance",
    label: "Selisih",
    width: "8%",
    align: "right",
    render: (r) => {
      const value = variance(r);
      if (value === null) return "-";
      return <span className={Math.abs(value) > 5 ? "font-semibold text-amber-700" : ""}>{formatPercent(value)}</span>;
    },
    sortValue: (r) => variance(r) ?? -999,
  },
  { key: "status", label: "Status", width: "16%", render: (r) => <JobStatus job={r} compact /> },
];

const searchText = (r: Row) => [r.number, r.name, r.operatorName, r.finishedBy ?? "", ...r.flags].join(" ");

const TEXT: Record<JobType, { title: string; subtitle: string; outputLabel: string }> = {
  PREP: {
    title: "Prep",
    subtitle: "Produksi bahan setengah jadi: takaran standar, pemakaian aktual, hasil, dan kendala.",
    outputLabel: "Batch prep selesai",
  },
  REPACK: {
    title: "Repack",
    subtitle: "Pengemasan ulang: bahan yang diambil, jumlah kemasan jadi, dan sisa.",
    outputLabel: "Kemasan dihasilkan",
  },
};

interface Total {
  name: string;
  unit: string;
  quantity: number;
}

function addTo(totals: Map<string, Total>, input: JobInput, quantity: number) {
  if (quantity <= 0) return;
  const key = `${input.name}|${input.unit}`;
  const total = totals.get(key) ?? { name: input.name, unit: input.unit, quantity: 0 };
  total.quantity += quantity;
  totals.set(key, total);
}

const sortTotals = (totals: Map<string, Total>) => [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, "id"));

function TotalsTable({ rows, empty }: { rows: Total[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-parang-muted">{empty}</p>;
  return (
    <div className="overflow-hidden rounded-lg border border-parang-outline/30 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
            <th scope="col" className="px-3.5 py-2 font-semibold">
              Bahan
            </th>
            <th scope="col" className="px-3.5 py-2 text-right font-semibold">
              Jumlah
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.name}|${row.unit}`} className="border-t border-parang-divider">
              <td className="px-3.5 py-2 text-parang-text">{row.name}</td>
              <td className="px-3.5 py-2 text-right tabular-nums text-parang-text">
                {formatQuantity(row.quantity)} {row.unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function JobManagement({ type }: { type: JobType }) {
  const text = TEXT[type];
  const { preset, setPreset, period } = usePeriod();
  const { data, error, reload } = usePortalData(() => fetchManagedJobs(type, period));
  const [open, setOpen] = useState<Row | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    void reload();
  }, [period, reload]);

  const summary = useMemo(() => {
    const rows = (data ?? []).filter((r) => r.status === "IN_PROGRESS" || isInPeriod(r.startedAt, period));
    const done = rows.filter(isDone);
    const standard = done.reduce((sum, r) => sum + r.standardOutput, 0);
    const actual = done.reduce((sum, r) => sum + (r.actualOutput ?? 0), 0);
    const waste = new Map<string, Total>();
    for (const job of rows) {
      for (const input of job.inputs) {
        const lost = job.issues.filter((i) => i.inputId === input.id).reduce((sum, i) => sum + i.quantity, 0);
        addTo(waste, input, lost);
      }
    }
    return {
      rows,
      doneCount: done.length,
      failedCount: rows.filter((r) => r.status === "DONE" && r.actualOutput === 0).length,
      actual,
      yieldShare: standard > 0 ? (actual / standard) * 100 : null,
      findingsCount: rows.filter(hasFindings).length,
      runningCount: rows.filter((r) => r.status === "IN_PROGRESS").length,
      waste: sortTotals(waste),
    };
  }, [data, period]);

  const outputUnit = summary.rows.find(isDone)?.outputUnit ?? (type === "REPACK" ? "bungkus" : "");

  return (
    <ManagePage
      title={text.title}
      subtitle={text.subtitle}
      actions={<PeriodSelect value={preset} onChange={setPreset} />}
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <LoadingNote />}
      {data && (
        <>
          <StatGrid>
            {type === "REPACK" ? (
              <Stat
                label={text.outputLabel}
                value={`${formatQuantity(summary.actual)} ${outputUnit}`}
                note={`${summary.doneCount} batch selesai · ${describePeriod(period)}`}
              />
            ) : (
              <Stat
                label={text.outputLabel}
                value={String(summary.doneCount)}
                note={`${summary.failedCount} gagal · ${describePeriod(period)}`}
              />
            )}
            <Stat
              label="Hasil terhadap standar"
              value={summary.yieldShare === null ? "-" : `${formatQuantity(Math.round(summary.yieldShare * 10) / 10)}%`}
              note="Total hasil dibanding total target"
              tone={summary.yieldShare !== null && Math.abs(summary.yieldShare - 100) > 5 ? "warning" : undefined}
            />
            <Stat
              label="Selesai dengan temuan"
              value={String(summary.findingsCount)}
              note="Selisih bahan atau kendala"
              tone={summary.findingsCount > 0 ? "warning" : undefined}
            />
            <Stat label="Dalam proses" value={String(summary.runningCount)} note="Bahan sudah keluar dari stok" />
          </StatGrid>

          <Panel title={`Daftar ${text.title.toLowerCase()}`} note="Pekerjaan yang dimulai dalam periode ini, ditambah yang masih berjalan.">
            <DataTable
              rows={summary.rows}
              columns={COLUMNS}
              searchText={searchText}
              searchPlaceholder="Cari nomor, item, atau petugas"
              statuses={STATUSES}
              initialSort={{ key: "started", descending: true }}
              onOpen={setOpen}
              emptyText="Tidak ada pekerjaan yang sesuai."
            />
          </Panel>

          <Panel title="Bahan terbuang yang dilaporkan" note="Kendala yang dicatat petugas, dijumlah per bahan.">
            <TotalsTable rows={summary.waste} empty="Tidak ada bahan terbuang yang dilaporkan." />
          </Panel>
        </>
      )}
      {open && (
        <DetailDrawer title={open.name} subtitle={`${open.number} · ${plannedText(open)}`} onClose={close}>
          <JobStatus job={open} />
          <JobDetails job={open} audit />
        </DetailDrawer>
      )}
    </ManagePage>
  );
}
