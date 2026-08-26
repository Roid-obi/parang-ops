/**
 * Formats a Rupiah amount for display.
 *
 * Per-BASE-UNIT costs are routinely fractions of a Rupiah (Rp 66,60 per
 * gram), so rounding everything to whole Rupiah the way totals are
 * formatted elsewhere would show "67" or, worse, "0" for anything
 * cheap. Anything under Rp 100 therefore keeps two decimals; larger
 * amounts round to whole Rupiah, where the fraction is noise.
 */
export function formatUnitCost(value: number | null | undefined): string {
  if (!value) return "0";
  return value < 100
    ? value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(value).toLocaleString("id-ID");
}

/** Whole-Rupiah total, with the "Rp" prefix. */
export function formatRupiah(value: number | null | undefined): string {
  return `Rp ${Math.round(value ?? 0).toLocaleString("id-ID")}`;
}
