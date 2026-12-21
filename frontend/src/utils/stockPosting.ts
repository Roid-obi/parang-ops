/** What the server did with stock after a sales import. */
export interface StockPosting {
  posted: number;
  unmatched: number;
  /** Sold according to the recipes, but not on record as stock. */
  shortages: { name: string; unit: string; missing: number }[];
  error?: string;
}

const MAX_LISTED = 8;

/** What the user has to look at after an import, or null when all is well. */
export function stockPostingNotice(posting: StockPosting): string | null {
  if (posting.error) {
    return `Penjualan tersimpan, tapi stok belum dipotong: ${posting.error} Coba lagi dengan tombol "Deduct stock now".`;
  }
  const { shortages } = posting;
  if (shortages.length === 0) return null;
  const list = shortages
    .slice(0, MAX_LISTED)
    .map((s) => `${s.name} kurang ${s.missing.toLocaleString("id-ID")} ${s.unit}`)
    .join("; ");
  const rest =
    shortages.length > MAX_LISTED ? `; dan ${shortages.length - MAX_LISTED} bahan lain` : "";
  return `Stok tercatat tidak cukup untuk penjualan ini: ${list}${rest}. Stoknya sekarang 0. Cek pembelian yang belum dicatat, resep, atau lakukan stok opname.`;
}
