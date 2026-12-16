import { WasteReason } from "@prisma/client";

export const WASTE_REASON_LABELS: Record<WasteReason, string> = {
  EXPIRED: "Kedaluwarsa",
  SPOILED: "Busuk",
  SPILLED: "Tumpah",
  FAILED_PRODUCTION: "Gagal produksi",
  OTHER: "Lainnya",
};

export function isWasteReason(value: unknown): value is WasteReason {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(WASTE_REASON_LABELS, value);
}

/** What is wrong with a new waste record's reason, or null when it's fine. */
export function wasteReasonError(reason: unknown, note: unknown): string | null {
  if (!isWasteReason(reason)) return "Pilih alasan waste.";
  if (reason === "OTHER" && !(typeof note === "string" && note.trim())) {
    return "Alasan Lainnya wajib disertai catatan.";
  }
  return null;
}

/** "Tumpah: kena senggol". Null when neither part was recorded. */
export function describeWasteReason(reason: WasteReason | null, note?: string | null): string | null {
  return [reason && WASTE_REASON_LABELS[reason], note].filter(Boolean).join(": ") || null;
}
