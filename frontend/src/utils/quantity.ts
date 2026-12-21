const THOUSANDS = /^\d{1,3}(\.\d{3})+(,\d+)?$/;

/** Reads a typed amount the Indonesian way: "1.500" is fifteen hundred,
 * "1,5" and "1.5" are one and a half. NaN for anything else. */
export function parseQuantity(text: string): number {
  const typed = text.trim();
  const plain = THOUSANDS.test(typed) ? typed.replace(/\./g, "") : typed;
  const normalized = plain.replace(",", ".");
  return /^\d*\.?\d+$/.test(normalized) ? Number(normalized) : NaN;
}

export function formatQuantity(value: number): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

export const formatRupiah = (value: number) => `Rp ${value.toLocaleString("id-ID")}`;
