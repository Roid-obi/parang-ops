import { OwnerDashboard } from "../../types/ownerDashboard";
import { wasteReasonLabel } from "../../types/waste";
import { formatRupiah } from "../purchases/format";
import { BigNumber, Card, DetailRow } from "./Card";

interface WasteCardProps {
  waste: OwnerDashboard["waste"];
  purchaseTotal: number;
  period: string;
}

export default function WasteCard({ waste, purchaseTotal, period }: WasteCardProps) {
  return (
    <Card title="Waste (Barang Terbuang)" note={period}>
      {waste.count === 0 ? (
        <p className="text-sm text-parang-subtle">Belum ada waste yang dicatat.</p>
      ) : (
        <>
          <BigNumber>{formatRupiah(waste.total)}</BigNumber>
          <dl className="mt-3 divide-y divide-parang-divider">
            <DetailRow
              label="Dari total pembelian"
              value={
                purchaseTotal > 0
                  ? `${((waste.total / purchaseTotal) * 100).toLocaleString("id-ID", {
                      maximumFractionDigits: 1,
                    })}%`
                  : "Belum ada pembelian"
              }
            />
            {waste.byReason.map(({ reason, total }) => (
              <DetailRow
                key={reason ?? "none"}
                label={wasteReasonLabel(reason)}
                value={formatRupiah(total)}
              />
            ))}
          </dl>

          <h3 className="mt-4 text-sm font-medium text-parang-text">Barang terbesar</h3>
          <ul className="mt-1 divide-y divide-parang-divider">
            {waste.topItems.map((item) => (
              <li
                key={`${item.name}|${item.unit}`}
                className="flex items-baseline justify-between gap-4 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block text-parang-text">{item.name}</span>
                  <span className="block text-xs text-parang-subtle">
                    <span className="font-mono">
                      {item.quantity.toLocaleString("id-ID", { maximumFractionDigits: 2 })}{" "}
                      {item.unit}
                    </span>{" "}
                    · {item.reasons.map(wasteReasonLabel).join(", ")}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-parang-text">
                  {formatRupiah(item.total)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
