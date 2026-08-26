import { useEffect, useState } from "react";
import { Package, ArrowLeftRight, AlertTriangle } from "lucide-react";

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

interface PackConversionResult {
  /** Only present when `withQuantity` is true. */
  quantity?: number;
  pricePerUnit: number;
}

interface PackPriceHelperProps {
  /** The ingredient's base/recipe unit — "gram", "ml", "pcs"... This
   * is what everything downstream (stock, recipes, costing) is
   * actually denominated in, which is exactly what gets confused with
   * a retail packaging unit ("1 pack") if there's nothing here to
   * catch it. May be empty before a unit has been chosen/typed. */
  satuan: string;
  /** When true, also shows "Number of Packs" and computes a total
   * quantity (e.g. "5 packs × 250g = 1250g") in addition to price —
   * used by all three forms (Add New Stock, New Purchase, Unplanned
   * Purchase), since planning "I need 5 packs this month" is just as
   * natural as buying by pack on an actual purchase. Pass false to
   * show only the Pack Size/Price-per-Pack → Price-per-Unit
   * conversion, with no quantity side. */
  withQuantity: boolean;
  active: boolean;
  onActiveChange: (active: boolean) => void;
  /** Fires with the computed result whenever all needed pack fields
   * are valid numbers > 0, or null while incomplete/inactive. The
   * parent is expected to write this straight into its own
   * quantity/pricePerUnit form state — that's the ONLY thing that
   * actually gets submitted; pack size/count/price-per-pack are pure
   * UI convenience and never sent to the API. */
  onCompute: (result: PackConversionResult | null) => void;
  /** Last known/recorded price for this ingredient, if any — used to
   * flag "this new price looks wildly different, did you mean per
   * pack instead of per {satuan}?" The single most common way this
   * mistake slips through unnoticed. */
  referencePricePerUnit?: number;
}

/**
 * "Buying by pack instead?" — solves the recurring mistake where
 * someone buys a 250g pack of cocoa powder for Rp 150.000 and types
 * "1" for quantity and "150000" for price/unit, silently recording
 * cocoa powder at Rp 150.000/GRAM (the ingredient's actual base unit)
 * instead of Rp 600/gram. Rather than asking the person to do that
 * division in their head, this collects what they actually know —
 * pack size, how many packs, price per pack — and computes the
 * base-unit quantity/price for them.
 */
export default function PackPriceHelper({
  satuan,
  withQuantity,
  active,
  onActiveChange,
  onCompute,
  referencePricePerUnit,
}: PackPriceHelperProps) {
  const [packSize, setPackSize] = useState("");
  const [packCount, setPackCount] = useState("1");
  const [pricePerPack, setPricePerPack] = useState("");

  const unit = satuan || "unit";

  const computedPricePerUnit =
    Number(packSize) > 0 && Number(pricePerPack) > 0
      ? Number(pricePerPack) / Number(packSize)
      : null;
  const computedQuantity =
    withQuantity && Number(packSize) > 0 && Number(packCount) > 0
      ? Number(packSize) * Number(packCount)
      : null;

  useEffect(() => {
    if (!active) return;
    if (computedPricePerUnit === null || (withQuantity && computedQuantity === null)) {
      onCompute(null);
      return;
    }
    onCompute(
      withQuantity
        ? { quantity: computedQuantity!, pricePerUnit: computedPricePerUnit }
        : { pricePerUnit: computedPricePerUnit }
    );
    // onCompute intentionally omitted — parents pass a fresh closure
    // each render, and including it here would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, packSize, packCount, pricePerPack, withQuantity]);

  const isOutlier =
    computedPricePerUnit !== null &&
    referencePricePerUnit &&
    referencePricePerUnit > 0 &&
    (computedPricePerUnit / referencePricePerUnit >= 3 ||
      computedPricePerUnit / referencePricePerUnit <= 1 / 3);

  if (!active) {
    return (
      <button
        type="button"
        onClick={() => onActiveChange(true)}
        className="flex items-center gap-1.5 text-xs font-medium text-parang-subtle hover:text-parang-text mt-1.5"
      >
        <Package className="w-3.5 h-3.5" />
        Buying by pack instead?
      </button>
    );
  }

  return (
    <div className="mt-2 bg-gray-50 border border-parang-divider rounded-lg p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-parang-text">Convert from pack price</span>
        <button
          type="button"
          onClick={() => onActiveChange(false)}
          className="flex items-center gap-1 text-xs text-parang-subtle hover:text-parang-text"
        >
          <ArrowLeftRight className="w-3 h-3" />
          Enter directly instead
        </button>
      </div>

      <div className={`grid ${withQuantity ? "grid-cols-3" : "grid-cols-2"} gap-2`}>
        <MiniField label={`Pack Size (${unit})`}>
          <input
            type="number"
            min="0"
            step="0.01"
            value={packSize}
            onChange={(e) => setPackSize(e.target.value)}
            placeholder="e.g. 250"
            className="input"
          />
        </MiniField>
        {withQuantity && (
          <MiniField label="Number of Packs">
            <input
              type="number"
              min="0"
              step="1"
              value={packCount}
              onChange={(e) => setPackCount(e.target.value)}
              placeholder="e.g. 1"
              className="input"
            />
          </MiniField>
        )}
        <MiniField label="Price per Pack (Rp)">
          <input
            type="number"
            min="0"
            value={pricePerPack}
            onChange={(e) => setPricePerPack(e.target.value)}
            placeholder="e.g. 150000"
            className="input"
          />
        </MiniField>
      </div>

      {computedPricePerUnit !== null && (
        <p className="text-xs text-parang-text">
          <span className="text-parang-subtle">≈ </span>
          <span className="font-mono font-medium">{formatRupiah(computedPricePerUnit)}</span>
          <span className="text-parang-subtle"> / {unit}</span>
          {withQuantity && computedQuantity !== null && (
            <>
              <span className="text-parang-subtle"> · total </span>
              <span className="font-mono font-medium">
                {computedQuantity} {unit}
              </span>
            </>
          )}
        </p>
      )}

      {isOutlier && (
        <p className="flex items-start gap-1.5 text-xs text-status-low bg-status-lowBg rounded-md px-2.5 py-2">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          This is {(computedPricePerUnit! / referencePricePerUnit!).toFixed(1)}× the last recorded
          price ({formatRupiah(referencePricePerUnit!)}/{unit}) — double check the pack size and
          unit before saving.
        </p>
      )}
    </div>
  );
}

function MiniField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] text-parang-subtle mb-1">{label}</span>
      {children}
    </label>
  );
}
