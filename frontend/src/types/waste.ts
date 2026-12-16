export type WasteReason = "EXPIRED" | "SPOILED" | "SPILLED" | "FAILED_PRODUCTION" | "OTHER";

export const WASTE_REASON_LABELS: Record<WasteReason, string> = {
  EXPIRED: "Kedaluwarsa",
  SPOILED: "Busuk",
  SPILLED: "Tumpah",
  FAILED_PRODUCTION: "Gagal produksi",
  OTHER: "Lainnya",
};

export const WASTE_REASON_OPTIONS = Object.entries(WASTE_REASON_LABELS) as [WasteReason, string][];

/** Null = recorded before a reason was required. */
export function wasteReasonLabel(reason: WasteReason | null) {
  return reason ? WASTE_REASON_LABELS[reason] : "Alasan belum dicatat";
}
