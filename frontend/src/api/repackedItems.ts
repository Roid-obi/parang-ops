import { API_URL } from "./config";
import { PaginatedResponse } from "../types/ingredient";
import {
  NewRepackedItemForm,
  RepackedItem,
  RepackedItemDetail,
  RepackedItemFilterOptions,
  RepackedItemFilterState,
} from "../types/repackedItem";

const BASE_URL = `${API_URL}/api/repacked-items`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchRepackedItems(
  search = "",
  page = 1,
  limit = 20,
  filters?: RepackedItemFilterState
): Promise<PaginatedResponse<RepackedItem>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.status.length) params.set("status", filters.status.join(","));
  if (filters?.sourceIngredientId) params.set("sourceIngredientId", filters.sourceIngredientId);
  if (filters?.inventoryType) params.set("inventoryType", filters.inventoryType);
  if (filters?.category) params.set("category", filters.category);

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Every Repacked Item matching the current search/filters (no
 * pagination) — used to export the entire filtered list, and to
 * populate the New Packed Stock modal's dropdown. */
export async function fetchAllRepackedItems(
  search = "",
  filters?: RepackedItemFilterState
): Promise<RepackedItem[]> {
  const data = await fetchRepackedItems(search, 1, 1000, filters);
  return data.items;
}

export async function fetchRepackedItemFilterOptions(): Promise<RepackedItemFilterOptions> {
  const res = await fetch(`${BASE_URL}/filter-options`);
  return handleResponse(res);
}

/** The details modal — definition plus its Repacking History. */
export async function fetchRepackedItemById(
  id: string,
  historyLimit = 50
): Promise<RepackedItemDetail> {
  const res = await fetch(`${BASE_URL}/${id}?historyLimit=${historyLimit}`);
  return handleResponse(res);
}

function buildPayload(form: NewRepackedItemForm) {
  return {
    name: form.name,
    sourceIngredientId: form.sourceIngredientId,
    packSize: Number(form.packSize),
    status: form.status,
  };
}

export async function createRepackedItem(form: NewRepackedItemForm): Promise<RepackedItem> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function updateRepackedItem(
  id: string,
  form: NewRepackedItemForm
): Promise<RepackedItem> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function deleteRepackedItem(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete repacked item");
  }
}

export async function resetRepackedItems(confirmationText: string): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText }),
  });
  return handleResponse(res);
}
