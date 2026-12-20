import {
  ComplianceStatus,
  KeuanganRevenue,
  MaterialUsage,
  OwnerDashboard,
} from "../../types/ownerDashboard";
import { formatPurchaseDate } from "../purchases/format";

// Wording and calculations shared by the cards and the downloaded report,
// so both always say the same thing.

/** Allowed gap between actual and theoretical HPP, as a share of revenue. */
const MAX_VARIANCE = 0.02;

export const COMPLIANCE_BADGES = {
  SESUAI: { text: "SESUAI", tone: "success" },
  PERLU_CEK: { text: "PERLU CEK", tone: "warning" },
  TERLAMBAT: { text: "TERLAMBAT", tone: "danger" },
  BELUM: { text: "BELUM", tone: "danger" },
} as const satisfies Record<ComplianceStatus, { text: string; tone: string }>;

export const IDLE_EVENT_LABELS: Record<
  OwnerDashboard["idleStock"]["items"][number]["sinceEvent"],
  string
> = {
  USED: "Terakhir dipakai",
  RECEIVED: "Masuk",
  RECORDED: "Tercatat sejak",
};

export const ACTUAL_USAGE_TITLE = "Pemakaian Bahan (HPP Aktual)";
export const USAGE_VARIANCE_TITLE = "HPP Teoritis vs Aktual";
export const FOOD_COST_TITLE = "Food Cost %";
export const FOOD_COST_QUESTION = "Berapa persen pendapatan habis untuk bahan?";
export const NO_IMPORT_WAITING_FOR = "belum ada impor penjualan Majoo untuk tanggal ini";

/** `month` is "YYYY-MM". */
export function monthLabel(month: string) {
  return new Date(`${month}-01`).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function dateLabel(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

export function formatPercent(share: number) {
  return `${(share * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

export function todayNote(data: OwnerDashboard) {
  return `Per hari ini, ${dateLabel(data.asOf)}`;
}

/** Which moment the inventory value is for. */
export function stockDateNote(data: OwnerDashboard) {
  const period = monthLabel(data.month);
  return {
    NOW: todayNote(data),
    MONTH_END: `Per akhir ${period}`,
    NOW_NO_HISTORY: `${todayNote(data)}. Nilai akhir ${period} tidak tersimpan`,
  }[data.inventoryBasis];
}

export function inventoryTypeTotals(data: OwnerDashboard): [type: string, total: number][] {
  const totals = new Map<string, number>();
  for (const { inventoryType, total } of data.inventory.byCategory) {
    totals.set(inventoryType, (totals.get(inventoryType) ?? 0) + total);
  }
  return [...totals];
}

/** False = sales aren't imported up to date, so sold goods can look idle. */
export function isUsageComplete(data: OwnerDashboard) {
  return data.compliance.find((check) => check.key === "salesImport")?.status === "SESUAI";
}

export function usageWaitingFor({ firstCountedAt }: Extract<MaterialUsage, { ready: false }>) {
  return firstCountedAt
    ? `setelah satu stok opname lengkap lagi, yang pertama ${formatPurchaseDate(firstCountedAt)}`
    : "setelah dua stok opname lengkap";
}

export type ReadyUsage = Extract<MaterialUsage, { ready: true }>;

export function usagePeriodNote({ opening, closing }: ReadyUsage) {
  return `Antara stok opname ${formatPurchaseDate(opening.countedAt)} dan ${formatPurchaseDate(
    closing.countedAt
  )}`;
}

export function actualUsageWarnings({ actual, unpricedItemCount }: ReadyUsage) {
  const warnings: string[] = [];
  if (actual < 0) {
    warnings.push(
      "Hasilnya minus, padahal pemakaian tidak mungkin minus. Periksa pembelian yang belum dicatat atau hitungan stok opname."
    );
  }
  if (unpricedItemCount > 0) {
    warnings.push(
      `${unpricedItemCount} barang yang dihitung belum punya harga, jadi nilainya Rp 0.`
    );
  }
  return warnings;
}

/** Null = no sales import to compare with. */
export function usageVariance({ theoretical, actual, daysWithoutImport }: ReadyUsage) {
  if (!theoretical) return null;

  const variance = actual - theoretical.cost;
  const ofRevenue = theoretical.revenue > 0 ? variance / theoretical.revenue : null;
  const badge =
    ofRevenue === null
      ? null
      : ofRevenue > MAX_VARIANCE
        ? ({ text: "DI ATAS BATAS", tone: "danger" } as const)
        : ofRevenue < -MAX_VARIANCE
          ? ({ text: "PERLU CEK", tone: "warning" } as const)
          : ({ text: "WAJAR", tone: "success" } as const);
  const gaps = [
    daysWithoutImport > 0 && `${daysWithoutImport} hari tanpa impor penjualan`,
    theoretical.unmappedCount > 0 && `${theoretical.unmappedCount} produk belum dipetakan`,
    theoretical.unpricedCount > 0 && `${theoretical.unpricedCount} produk dengan bahan tanpa harga`,
  ].filter(Boolean);

  return {
    variance,
    theoreticalCost: theoretical.cost,
    /** Null = nothing to divide by, for both shares. */
    ofTheoretical: theoretical.cost > 0 ? variance / theoretical.cost : null,
    ofRevenue,
    badge,
    warning: gaps.length > 0 ? `HPP teoritis terlalu kecil karena ada ${gaps.join(", ")}.` : null,
  };
}

/** "1 Desember 2026" to "14 Desember 2026", from "YYYY-MM-DD" days. */
function dayRangeLabel(from: string, to: string) {
  return from === to ? dateLabel(from) : `${dateLabel(from)} sampai ${dateLabel(to)}`;
}

/** Keuangan has closed the books for every day of the revenue. */
function isFinal({ to, closedThrough }: KeuanganRevenue) {
  return closedThrough !== null && closedThrough >= to;
}

export type FoodCostView =
  | { ready: false; waitingFor: string }
  | {
      ready: true;
      note: string;
      ratio: number | null;
      cost: number;
      revenue: KeuanganRevenue;
      badge: { text: string; tone: "success" | "danger" } | null;
      warnings: string[];
    };

/** Food Cost %: HPP aktual over Keuangan's pendapatan bersih for the
 * same days, against Keuangan's limit. */
export function foodCostView({ foodCost, materialUsage }: OwnerDashboard): FoodCostView {
  if (foodCost.status === "WAITING_USAGE") {
    return {
      ready: false,
      waitingFor: materialUsage.ready ? "setelah dua stok opname lengkap" : usageWaitingFor(materialUsage),
    };
  }
  if (foodCost.status === "NOT_CONFIGURED") {
    return { ready: false, waitingFor: "koneksi ke app Keuangan belum diatur di server" };
  }
  if (foodCost.status === "UNAVAILABLE") {
    return { ready: false, waitingFor: `pendapatan dari app Keuangan belum bisa diambil: ${foodCost.reason}` };
  }

  const { revenue, ratio, cost } = foodCost;
  const emptyDays = revenue.days - revenue.daysWithRevenue;
  const warnings = [
    !isFinal(revenue) &&
      "Angka sementara: Keuangan belum tutup buku untuk semua tanggal ini, jadi pendapatannya masih bisa berubah.",
    emptyDays > 0 &&
      `${emptyDays} hari belum ada omzet di Keuangan (abaikan bila kedai tutup).`,
    revenue.notOkDays > 0 &&
      `${revenue.notOkDays} hari omzet di Keuangan belum direalisasi atau perlu dicek.`,
    cost < 0 && "HPP aktual minus, jadi persentasenya belum bisa dipakai.",
  ].filter((warning): warning is string => Boolean(warning));

  return {
    ready: true,
    note: `Pendapatan dari app Keuangan, ${dayRangeLabel(revenue.from, revenue.to)}`,
    ratio,
    cost,
    revenue,
    badge:
      ratio === null || cost < 0
        ? null
        : ratio > revenue.foodCostLimit
          ? { text: "DI ATAS BATAS", tone: "danger" }
          : { text: "DALAM BATAS", tone: "success" },
    warnings,
  };
}
