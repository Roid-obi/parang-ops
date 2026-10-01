import { API_URL } from "./config";
import { PaginatedResponse } from "../types/ingredient";
import { CategoryFilterState, NewCategoryForm, PrepCategory, PrepCategoryDetail } from "../types/category";
import {
  NewPrepItemForm,
  PrepItem,
  PrepItemDetail,
  PrepItemFilterOptions,
  PrepItemFilterState,
} from "../types/prepItem";

const CATEGORY_URL = `${API_URL}/api/prep-categories`;
const ITEM_URL = `${API_URL}/api/prep-items`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

/* ------------------------------------------------------------------ */
/* Prep Categories                                                     */
/* ------------------------------------------------------------------ */

export async function fetchPrepCategories(
  search = "",
  page = 1,
  limit = 20,
  status?: CategoryFilterState["status"]
): Promise<PaginatedResponse<PrepCategory>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (status?.length) params.set("status", status.join(","));
  const res = await fetch(`${CATEGORY_URL}?${params.toString()}`);
  return handleResponse(res);
}

export async function fetchAllPrepCategories(
  search = "",
  status?: CategoryFilterState["status"]
): Promise<PrepCategory[]> {
  const data = await fetchPrepCategories(search, 1, 1000, status);
  return data.items;
}

/** Every Active prep category, for the Add Prep Items dropdown. */
export async function fetchActivePrepCategories(): Promise<PrepCategory[]> {
  return fetchAllPrepCategories("", ["ACTIVE"]);
}

export async function fetchPrepCategoryById(
  id: string,
  itemSearch = ""
): Promise<PrepCategoryDetail> {
  const params = itemSearch ? `?search=${encodeURIComponent(itemSearch)}` : "";
  const res = await fetch(`${CATEGORY_URL}/${id}${params}`);
  return handleResponse(res);
}

function categoryPayload(form: NewCategoryForm) {
  return { name: form.name, description: form.description || null, status: form.status };
}

export async function createPrepCategory(form: NewCategoryForm): Promise<PrepCategory> {
  const res = await fetch(CATEGORY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(categoryPayload(form)),
  });
  return handleResponse(res);
}

export async function updatePrepCategory(id: string, form: NewCategoryForm): Promise<PrepCategory> {
  const res = await fetch(`${CATEGORY_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(categoryPayload(form)),
  });
  return handleResponse(res);
}

export async function deletePrepCategory(id: string): Promise<void> {
  const res = await fetch(`${CATEGORY_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete prep category");
  }
}

/* ------------------------------------------------------------------ */
/* Prep Items                                                          */
/* ------------------------------------------------------------------ */

export async function fetchPrepItems(
  search = "",
  page = 1,
  limit = 20,
  filters?: PrepItemFilterState
): Promise<PaginatedResponse<PrepItem>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.status.length) params.set("status", filters.status.join(","));
  if (filters?.prepCategoryId) params.set("prepCategoryId", filters.prepCategoryId);
  if (filters?.repackedItemId) params.set("repackedItemId", filters.repackedItemId);
  const res = await fetch(`${ITEM_URL}?${params.toString()}`);
  return handleResponse(res);
}

export async function fetchAllPrepItems(
  search = "",
  filters?: PrepItemFilterState
): Promise<PrepItem[]> {
  const data = await fetchPrepItems(search, 1, 1000, filters);
  return data.items;
}

export async function fetchPrepItemById(id: string): Promise<PrepItemDetail> {
  const res = await fetch(`${ITEM_URL}/${id}`);
  return handleResponse(res);
}

export async function fetchPrepItemFilterOptions(): Promise<PrepItemFilterOptions> {
  const res = await fetch(`${ITEM_URL}/filter-options`);
  return handleResponse(res);
}

function itemPayload(form: NewPrepItemForm) {
  return {
    name: form.name,
    prepCategoryId: form.prepCategoryId,
    ingredients: form.ingredients
      .filter((i) => Boolean(i.itemId))
      .map((i) => ({
        sourceType: i.sourceType,
        repackedItemId: i.sourceType === "REPACKED" ? i.itemId : null,
        rawIngredientId: i.sourceType === "RAW" ? i.itemId : null,
        sourcePrepItemId: i.sourceType === "PREP" ? i.itemId : null,
        quantity: Number(i.quantity) || 1,
      })),
    status: form.status,
    outputQty: form.outputQty,
    outputUnit: form.outputUnit,
  };
}

export async function createPrepItem(form: NewPrepItemForm): Promise<PrepItem> {
  const res = await fetch(ITEM_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(itemPayload(form)),
  });
  return handleResponse(res);
}

export async function updatePrepItem(id: string, form: NewPrepItemForm): Promise<PrepItem> {
  const res = await fetch(`${ITEM_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(itemPayload(form)),
  });
  return handleResponse(res);
}

export async function deletePrepItem(id: string): Promise<void> {
  const res = await fetch(`${ITEM_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete prep item");
  }
}

export async function resetPrepItems(confirmationText: string): Promise<{ message: string }> {
  const res = await fetch(`${ITEM_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText }),
  });
  return handleResponse(res);
}
