import { CountableItem } from "../../types/stockOpname";
import { CountEntry, countedQuantity, isStale } from "./countDraft";
import { formatQuantity, formatQuantityDelta } from "./format";

interface CountRowProps {
  item: CountableItem;
  entry?: CountEntry;
  onChange: (packs: string, loose: string) => void;
}

/** The system stock only shows once a count is entered, so people write
 * down what they see instead of copying the number. */
export default function CountRow({ item, entry, onChange }: CountRowProps) {
  const stale = isStale(item, entry);
  const packs = stale ? "" : entry?.packs ?? "";
  const loose = stale ? "" : entry?.loose ?? "";
  const counted = countedQuantity(item, entry);
  const difference = counted === null ? 0 : counted - item.stock;

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-medium text-parang-text">{item.name}</p>
        {item.purchaseUnit && (
          <p className="text-xs text-parang-subtle">
            1 {item.purchaseUnit.name} = {formatQuantity(item.purchaseUnit.size)} {item.unit}
          </p>
        )}
        {counted !== null && (
          <p className="mt-0.5 text-xs text-parang-subtle">
            Sistem {formatQuantity(item.stock)} {item.unit} ·{" "}
            {difference === 0 ? (
              <span className="font-medium text-status-instock">Cocok</span>
            ) : (
              <span className="font-medium text-status-low">
                Selisih {formatQuantityDelta(difference)} {item.unit}
              </span>
            )}
          </p>
        )}
        {stale && (
          <p className="mt-0.5 text-xs font-medium text-status-low">
            Stok berubah sejak dihitung. Hitung ulang.
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {item.purchaseUnit && (
          <QuantityInput
            label={`${item.name}, jumlah ${item.purchaseUnit.name}`}
            unit={item.purchaseUnit.name}
            value={packs}
            onChange={(value) => onChange(value, loose)}
          />
        )}
        <QuantityInput
          label={`${item.name}, jumlah ${item.unit}`}
          unit={item.unit}
          value={loose}
          onChange={(value) => onChange(packs, value)}
        />
      </div>
    </li>
  );
}

interface QuantityInputProps {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
}

function QuantityInput({ label, unit, value, onChange }: QuantityInputProps) {
  return (
    <label className="block w-24">
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value.replace("-", ""))}
        // Scrolling the page over a focused number field would change it.
        onWheel={(e) => e.currentTarget.blur()}
        className="input min-h-[48px] text-right font-mono"
      />
      <span className="mt-0.5 block truncate text-center text-xs text-parang-subtle">{unit}</span>
    </label>
  );
}
