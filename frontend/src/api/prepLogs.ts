import { API_URL } from "./config";
import { NewPrepLogForm, PaginatedPrepLogs, PrepLog } from "../types/prepLog";

const BASE_URL = `${API_URL}/api/prep-logs`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchPrepLogs(
  search = "",
  page = 1,
  limit = 20,
  filters?: {
    prepItemId?: string;
    prepCategoryId?: string;
    preparedIngredientId?: string;
    loggedFrom?: string;
    loggedTo?: string;
  }
): Promise<PaginatedPrepLogs> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.prepItemId) params.set("prepItemId", filters.prepItemId);
  if (filters?.prepCategoryId) params.set("prepCategoryId", filters.prepCategoryId);
  if (filters?.preparedIngredientId)
    params.set("preparedIngredientId", filters.preparedIngredientId);
  if (filters?.loggedFrom) params.set("loggedFrom", filters.loggedFrom);
  if (filters?.loggedTo) params.set("loggedTo", filters.loggedTo);
  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Every batch logged against one prep stock pool — the detail modal's
 * own history list. */
export async function fetchPrepLogsForStock(preparedIngredientId: string): Promise<PrepLog[]> {
  const data = await fetchPrepLogs("", 1, 100, { preparedIngredientId });
  return data.items;
}

/** Only the prep item, who prepped it and when are sent — the server
 * derives the inputs, output quantity and unit from the recipe. */
export async function createPrepLog(form: NewPrepLogForm): Promise<PrepLog> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prepItemId: form.prepItemId,
      prepBatchId: form.prepBatchId,
      assignedStaff: form.preppedBy,
      preparedAt: form.preparedAt || null,
      quantity: Number(form.quantity),
    }),
  });
  return handleResponse(res);
}

export async function deletePrepLog(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete preparation log");
  }
}
