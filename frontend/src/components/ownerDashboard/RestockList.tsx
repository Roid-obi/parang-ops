import { useMemo, useState } from "react";
import { ChevronRight, ShoppingCart } from "lucide-react";
import { RestockItem } from "../../types/ownerDashboard";
import CapsuleBadge from "../CapsuleBadge";
import { formatPurchaseDate, formatRupiah } from "../purchases/format";

interface RestockListProps {
  items: RestockItem[];
  /** Opens the purchase form with these items filled in. */
  onPurchase: (supplierId: string, rawIngredientIds: string[]) => void;
}

interface SupplierGroup {
  /** Null = items without a linked supplier. */
  supplier: { id: string; name: string } | null;
  items: RestockItem[];
}

/**
 * What needs buying, grouped by supplier because one purchase is always
 * from one supplier. Tick the items, then open the purchase form with
 * them already filled in.
 */
export default function RestockList({ items, onPurchase }: RestockListProps) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const groups = useMemo(() => {
    const bySupplier = new Map<string, SupplierGroup>();
    for (const item of items) {
      const key = item.supplier?.id ?? "";
      const group = bySupplier.get(key) ?? { supplier: item.supplier, items: [] };
      group.items.push(item);
      bySupplier.set(key, group);
    }
    return [...bySupplier.values()].sort((a, b) => b.items.length - a.items.length);
  }, [items]);

  if (items.length === 0) {
    return <p className="text-sm text-parang-subtle">Semua stok di atas batas minimum.</p>;
  }

  function setChecked(ids: string[], checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <div className="divide-y divide-parang-divider border-y border-parang-divider">
      {groups.map(({ supplier, items: groupItems }) => {
        const ids = groupItems.map((item) => item.id);
        const chosen = ids.filter((id) => selected.has(id));
        const outCount = groupItems.filter((item) => item.tier === "OUT_OF_STOCK").length;
        return (
          <details key={supplier?.id ?? "none"} className="group">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 py-2 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 shrink-0 text-parang-subtle transition-transform group-open:rotate-90" />
              <span className="min-w-0 flex-1 text-sm font-medium text-parang-text">
                {supplier?.name ?? "Belum ada supplier"}
              </span>
              <span className="shrink-0 text-right text-xs text-parang-subtle">
                {outCount > 0 && `${outCount} habis`}
                {outCount > 0 && outCount < groupItems.length && " · "}
                {outCount < groupItems.length && `${groupItems.length - outCount} di bawah minimum`}
              </span>
            </summary>

            <div className="pb-4">
              {!supplier && (
                <p className="pb-2 text-xs text-parang-subtle">
                  Hubungkan barang ini ke supplier di Master Data › Suppliers supaya bisa dibeli
                  lewat form.
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[500px] text-left text-sm">
                  <thead className="text-xs text-parang-subtle">
                    <tr>
                      {supplier && (
                        <th className="w-12 font-medium">
                          <CheckboxCell
                            label={`Pilih semua barang ${supplier.name}`}
                            checked={chosen.length === ids.length}
                            onChange={(checked) => setChecked(ids, checked)}
                          />
                        </th>
                      )}
                      <th className="py-2 pr-4 font-medium">Barang</th>
                      <th className="py-2 pr-4 text-right font-medium">Stok</th>
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 font-medium">Pembelian terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parang-divider">
                    {groupItems.map((item) => (
                      <tr key={item.id}>
                        {supplier && (
                          <td>
                            <CheckboxCell
                              label={`Pilih ${item.name}`}
                              checked={selected.has(item.id)}
                              onChange={(checked) => setChecked([item.id], checked)}
                            />
                          </td>
                        )}
                        <td className="py-2 pr-4 text-parang-text">
                          {item.name}
                          <span className="block text-xs text-parang-subtle">
                            {item.category ?? "Tanpa kategori"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-4 text-right font-mono text-parang-text">
                          {item.stock.toLocaleString("id-ID")} {item.unit}
                          <span className="block text-xs text-parang-subtle">
                            min {item.minimum.toLocaleString("id-ID")}
                          </span>
                        </td>
                        <td className="py-2 pr-4">
                          {item.tier === "OUT_OF_STOCK" ? (
                            <CapsuleBadge text="Habis" tone="danger" />
                          ) : (
                            <CapsuleBadge text="Di bawah minimum" tone="warning" />
                          )}
                        </td>
                        <td className="py-2 text-xs text-parang-subtle">
                          {item.lastPurchase ? (
                            <>
                              <span className="block whitespace-nowrap font-mono text-sm text-parang-text">
                                {formatRupiah(item.lastPurchase.price)}/{item.lastPurchase.priceUnit}
                              </span>
                              {item.lastPurchase.supplier},{" "}
                              {formatPurchaseDate(item.lastPurchase.purchasedAt)}
                            </>
                          ) : (
                            "Belum ada catatan"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {supplier && (
                <button
                  type="button"
                  disabled={chosen.length === 0}
                  onClick={() => onPurchase(supplier.id, chosen)}
                  className="mt-3 inline-flex min-h-[48px] items-center gap-2 rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep disabled:opacity-50"
                >
                  <ShoppingCart className="h-4 w-4" />
                  {chosen.length === 0
                    ? "Pilih barang terlebih dahulu"
                    : `Catat pembelian (${chosen.length} barang)`}
                </button>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** The label gives the small box a finger-sized target. */
function CheckboxCell({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex h-12 w-12 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5"
      />
    </label>
  );
}
