import { ChevronRight } from "lucide-react";
import { OwnerDashboard } from "../../types/ownerDashboard";
import { formatPurchaseDate, formatRupiah } from "../purchases/format";
import { Card } from "./Card";

interface PriceIncreaseCardProps {
  priceIncreases: OwnerDashboard["priceIncreases"];
  period: string;
}

export default function PriceIncreaseCard({ priceIncreases, period }: PriceIncreaseCardProps) {
  const { items, comparedCount } = priceIncreases;
  return (
    <Card
      title="Kenaikan Harga Beli"
      note={`Pembelian terakhir di ${period} dibanding pembelian sebelumnya, naik lebih dari 5%.`}
    >
      {items.length === 0 ? (
        <p className="text-sm text-parang-subtle">
          {comparedCount === 0
            ? "Belum ada barang yang dibeli lebih dari sekali, jadi harganya belum bisa dibandingkan."
            : `Tidak ada kenaikan di atas 5% dari ${comparedCount} barang yang bisa dibandingkan.`}
        </p>
      ) : (
        <ul className="divide-y divide-parang-divider">
          {items.map((item) => (
            <li key={item.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-4 text-sm">
                <span className="min-w-0 font-medium text-parang-text">{item.name}</span>
                <span className="shrink-0 font-mono font-medium text-status-low">
                  Naik{" "}
                  {(item.increase * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%
                </span>
              </div>
              <p className="mt-0.5 font-mono text-sm text-parang-text">
                {formatRupiah(item.previousPrice)} → {formatRupiah(item.latestPrice)} /{" "}
                {item.priceUnit}
              </p>
              <p className="text-xs text-parang-subtle">
                {formatPurchaseDate(item.previousAt)} → {formatPurchaseDate(item.latestAt)}
              </p>
              {item.menus.length === 0 ? (
                <p className="mt-1 text-xs text-parang-subtle">
                  Tidak dipakai di resep menu mana pun.
                </p>
              ) : (
                <details className="group">
                  <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-1 text-sm font-medium text-accent-primary [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
                    {item.menus.length} menu terdampak
                  </summary>
                  <p className="pb-1 text-sm text-parang-text">{item.menus.join(", ")}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
