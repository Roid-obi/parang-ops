import { formatRupiah } from "../purchases/format";

export function formatQuantity(value: number) {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function signOf(value: number) {
  return value > 0 ? "+" : value < 0 ? "−" : "";
}

export function formatQuantityDelta(value: number) {
  return signOf(value) + formatQuantity(Math.abs(value));
}

export function formatRupiahDelta(value: number) {
  return signOf(value) + formatRupiah(Math.abs(value));
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}
