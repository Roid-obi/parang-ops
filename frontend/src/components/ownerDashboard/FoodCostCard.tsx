import { OwnerDashboard } from "../../types/ownerDashboard";
import CapsuleBadge from "../CapsuleBadge";
import { formatRupiah } from "../purchases/format";
import { BigNumber, Card, DetailRow, PendingCard } from "./Card";
import { FOOD_COST_QUESTION, FOOD_COST_TITLE, foodCostView, formatPercent } from "./figures";

/** Card 6: HPP aktual over the revenue Kopi Parang Keuangan recorded for
 * the same days. */
export default function FoodCostCard({ data }: { data: OwnerDashboard }) {
  const view = foodCostView(data);
  if (!view.ready) {
    return (
      <PendingCard title={FOOD_COST_TITLE} question={FOOD_COST_QUESTION} waitingFor={view.waitingFor} />
    );
  }

  const { ratio, cost, revenue, badge, warnings, note } = view;
  return (
    <Card title={FOOD_COST_TITLE} note={note}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BigNumber>{ratio === null ? "Belum ada pendapatan" : formatPercent(ratio)}</BigNumber>
        {badge && <CapsuleBadge {...badge} />}
      </div>
      <dl className="mt-3 divide-y divide-parang-divider">
        <DetailRow label="HPP aktual" value={formatRupiah(cost)} />
        <DetailRow label="Pendapatan bersih" value={formatRupiah(revenue.netRevenue)} />
        <DetailRow
          label="Batas dari Keuangan"
          value={formatPercent(revenue.foodCostLimit)}
          alert={badge?.tone === "danger"}
        />
      </dl>
      <p className="mt-2 text-xs text-parang-subtle">
        Pendapatan bersih = omzet setelah selisih kas dan EDC, dikurangi PBJT{" "}
        {formatRupiah(revenue.pbjt)}.
      </p>
      {warnings.map((warning) => (
        <p key={warning} className="mt-3 rounded-md bg-accent-warningBg px-3 py-2 text-sm text-parang-text">
          {warning}
        </p>
      ))}
    </Card>
  );
}
