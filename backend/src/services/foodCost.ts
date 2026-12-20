import { MIN_INTEGRATION_KEY_LENGTH } from "../middleware/integrationKey";
import { MaterialUsage } from "./materialUsage";

const TIMEOUT_MS = 8000;

/** What Kopi Parang Keuangan answers on GET /api/integration/revenue. */
export interface KeuanganRevenue {
  from: string;
  to: string;
  /** Pendapatan bersih: takings after cash and EDC differences, less PBJT. */
  netRevenue: number;
  /** PBJT on those takings, at the tariff in Keuangan's settings. */
  pbjt: number;
  days: number;
  daysWithRevenue: number;
  /** Days whose takings Keuangan still flags (not yet realised, cash difference). */
  notOkDays: number;
  /** Keuangan's Food Cost limit, 0.35 = 35%. */
  foodCostLimit: number;
  /** Last day of the last closed month. Null = nothing closed yet. */
  closedThrough: string | null;
}

export type FoodCost =
  /** No HPP aktual yet: it needs two complete stock counts. */
  | { status: "WAITING_USAGE" }
  /** KEUANGAN_API_URL or KEUANGAN_INTEGRATION_KEY isn't set. */
  | { status: "NOT_CONFIGURED" }
  | { status: "UNAVAILABLE"; reason: string }
  | {
      status: "READY";
      /** HPP aktual for the same days as `revenue`. */
      cost: number;
      revenue: KeuanganRevenue;
      /** cost / revenue.netRevenue. Null = no revenue recorded for those days. */
      ratio: number | null;
    };

async function fetchRevenue(firstDay: string, lastDay: string): Promise<KeuanganRevenue> {
  const base = (process.env.KEUANGAN_API_URL ?? "").replace(/\/+$/, "");
  const url = `${base}/api/integration/revenue?from=${firstDay}&to=${lastDay}`;
  const response = await fetch(url, {
    headers: { "X-Integration-Key": process.env.KEUANGAN_INTEGRATION_KEY ?? "" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  if (!response.ok) {
    throw new Error(body?.message ?? `Keuangan menjawab HTTP ${response.status}.`);
  }
  return body as KeuanganRevenue;
}

/**
 * Food Cost %: HPP aktual divided by the pendapatan bersih Kopi Parang
 * Keuangan recorded for the same days, i.e. between the two stock counts.
 * Keuangan's figure is read, never stored here.
 */
export async function getFoodCost(usage: MaterialUsage): Promise<FoodCost> {
  if (!usage.ready) return { status: "WAITING_USAGE" };
  if (
    !process.env.KEUANGAN_API_URL ||
    (process.env.KEUANGAN_INTEGRATION_KEY ?? "").length < MIN_INTEGRATION_KEY_LENGTH
  ) {
    return { status: "NOT_CONFIGURED" };
  }
  try {
    const revenue = await fetchRevenue(usage.period.firstDay, usage.period.lastDay);
    return {
      status: "READY",
      cost: usage.actual,
      revenue,
      ratio: revenue.netRevenue > 0 ? usage.actual / revenue.netRevenue : null,
    };
  } catch (error) {
    console.error("getFoodCost error:", error);
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return {
      status: "UNAVAILABLE",
      reason: timedOut
        ? "App Keuangan tidak menjawab."
        : error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : "App Keuangan tidak bisa dihubungi.",
    };
  }
}
