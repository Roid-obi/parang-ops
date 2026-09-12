import { API_URL } from "./config";
import { DashboardMonth, DashboardResponse } from "../types/dashboard";

/**
 * The whole Dashboard in one request, scoped to one calendar month.
 * An empty `month` asks the server to choose — it answers with the
 * newest month that actually has sales, so a freshly imported period
 * is what you land on rather than an empty current month.
 */
export async function fetchDashboard(
  month: DashboardMonth,
  signal?: AbortSignal
): Promise<DashboardResponse> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  const res = await fetch(`${API_URL}/api/dashboard${query}`, { signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}
