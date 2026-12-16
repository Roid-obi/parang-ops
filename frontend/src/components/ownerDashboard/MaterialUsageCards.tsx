import { MaterialUsage } from "../../types/ownerDashboard";
import CapsuleBadge from "../CapsuleBadge";
import { formatRupiah } from "../purchases/format";
import { formatRupiahDelta } from "../stockOpname/format";
import { BigNumber, Card, DetailRow, PendingCard } from "./Card";
import {
  ACTUAL_USAGE_TITLE,
  actualUsageWarnings,
  formatPercent,
  NO_IMPORT_WAITING_FOR,
  ReadyUsage,
  USAGE_VARIANCE_TITLE,
  usagePeriodNote,
  usageVariance,
  usageWaitingFor,
} from "./figures";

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
    const waitingFor = usageWaitingFor(usage);
    return (
      <>
        <PendingCard
          title={ACTUAL_USAGE_TITLE}
          question="Berapa bahan yang benar-benar terpakai?"
          waitingFor={waitingFor}
        />
        <PendingCard
          title={USAGE_VARIANCE_TITLE}
          question="Ada kebocoran atau tidak?"
          waitingFor={waitingFor}
        />
      </>
    );
  }

  return (
    <>
      <Card title={ACTUAL_USAGE_TITLE} note={usagePeriodNote(usage)}>
        <BigNumber>{formatRupiah(usage.actual)}</BigNumber>
        <dl className="mt-3 divide-y divide-parang-divider">
          <DetailRow label="Persediaan awal" value={formatRupiah(usage.opening.value)} />
          <DetailRow label="+ Pembelian" value={formatRupiah(usage.purchases)} />
          <DetailRow label="− Persediaan akhir" value={formatRupiah(usage.closing.value)} />
        </dl>
        {actualUsageWarnings(usage).map((warning) => (
          <Warning key={warning}>{warning}</Warning>
        ))}
      </Card>
      <VarianceCard usage={usage} />
    </>
  );
}

function VarianceCard({ usage }: { usage: ReadyUsage }) {
  const note = usagePeriodNote(usage);
  const result = usageVariance(usage);
  if (!result) {
    return (
      <PendingCard
        title={USAGE_VARIANCE_TITLE}
        question={note}
        waitingFor={NO_IMPORT_WAITING_FOR}
      />
    );
  }

  const { variance, theoreticalCost, ofTheoretical, ofRevenue, badge, warning } = result;
  return (
    <Card title={USAGE_VARIANCE_TITLE} note={note}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BigNumber>{formatRupiahDelta(variance)}</BigNumber>
        {badge && <CapsuleBadge {...badge} />}
      </div>
      <dl className="mt-3 divide-y divide-parang-divider">
        <DetailRow label="HPP aktual" value={formatRupiah(usage.actual)} />
        <DetailRow label="HPP teoritis (resep)" value={formatRupiah(theoreticalCost)} />
        <DetailRow
          label="Selisih dari teoritis"
          value={ofTheoretical === null ? "Belum bisa dihitung" : formatPercent(ofTheoretical)}
        />
        <DetailRow
          label="Selisih dari pendapatan (batas 2%)"
          value={ofRevenue === null ? "Belum ada pendapatan" : formatPercent(ofRevenue)}
          alert={badge?.tone === "danger"}
        />
      </dl>
      {warning && <Warning>{warning}</Warning>}
    </Card>
  );
}
