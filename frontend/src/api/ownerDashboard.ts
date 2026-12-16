import { API_URL } from "./config";
import { OwnerDashboard } from "../types/ownerDashboard";

/** `month` is "YYYY-MM". */
export async function fetchOwnerDashboard(
  month: string,
  signal?: AbortSignal
): Promise<OwnerDashboard> {
  const res = await fetch(`${API_URL}/api/owner-dashboard?month=${month}`, { signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}
