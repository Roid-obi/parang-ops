import { API_URL } from "./config";
import {
  EditPreparedIngredientForm,
  NewPreparedIngredientForm,
  PaginatedPreparedIngredients,
  PreparedIngredient,
  PreparedIngredientFilterState,
} from "../types/preparedIngredient";
import { UsageHistoryEntry } from "../types/rawIngredientStock";

const BASE_URL = `${API_URL}/api/prepared-ingredients`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchPreparedIngredients(
  search = "",
  page = 1,
  limit = 50,
  filters?: Partial<PreparedIngredientFilterState> & {
    loggedFrom?: string;
    loggedTo?: string;
    /** Only pools with at least one logged batch — what the
     * Preparation Log page uses so a Prep Item definition alone never
     * produces a card. */
    hasLogs?: boolean;
  }
): Promise<PaginatedPreparedIngredients> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.stockCategory) params.set("stockCategory", filters.stockCategory);
  if (filters?.subKategori) params.set("subKategori", filters.subKategori);
  if (filters?.assignedStaff) params.set("assignedStaff", filters.assignedStaff);
  if (filters?.loggedFrom) params.set("loggedFrom", filters.loggedFrom);
  if (filters?.loggedTo) params.set("loggedTo", filters.loggedTo);
  if (filters?.hasLogs) params.set("hasLogs", "true");

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Every prep stock pool (no pagination) — dropdowns and lookups. */
export async function fetchAllPreparedIngredients(): Promise<PreparedIngredient[]> {
  const data = await fetchPreparedIngredients("", 1, 1000);
  return data.items;
}

/** Only pools with real logged batches behind them — the Preparation
 * Log page's card grid. A Prep Item that has never been prepped is
 * master data, not actual data, so it must not appear here. */
export async function fetchLoggedPrepStock(): Promise<PreparedIngredient[]> {
  const data = await fetchPreparedIngredients("", 1, 1000, { hasLogs: true });
  return data.items;
}

export async function fetchPreparedIngredientById(id: string): Promise<PreparedIngredient> {
  const res = await fetch(`${BASE_URL}/${id}`);
  return handleResponse(res);
}

/** The detail modal's Usage History panel — batches that added to this
 * pool and transactions that drew it down, as one signed timeline. */
export async function fetchPreparedUsageHistory(
  id: string,
  limit = 20
): Promise<UsageHistoryEntry[]> {
  const res = await fetch(`${BASE_URL}/${id}/usage-history?limit=${limit}`);
  const data = await handleResponse<{ items: UsageHistoryEntry[] }>(res);
  return data.items;
}

export async function createPreparedIngredient(
  form: NewPreparedIngredientForm
): Promise<PreparedIngredient> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: form.name,
      satuan: form.satuan,
      yieldRatio: Number(form.yieldRatio) || 1,
      costGroup: form.costGroup,
      lowStockThreshold: Number(form.lowStockThreshold) || 2,
    }),
  });
  return handleResponse(res);
}

export async function updatePreparedIngredient(
  id: string,
  form: EditPreparedIngredientForm
): Promise<PreparedIngredient> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lowStockThreshold: Number(form.lowStockThreshold) || 2,
      yieldRatio: Number(form.yieldRatio) || 1,
      costGroup: form.costGroup,
      imageUrl: form.imageUrl || null,
    }),
  });
  return handleResponse(res);
}

export async function deletePreparedIngredient(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete prepared ingredient");
  }
}
