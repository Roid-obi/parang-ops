import { API_URL } from "./config";
import { Menu, NewMenuForm, PaginatedMenus } from "../types/menu";

const BASE_URL = `${API_URL}/api/menus`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

function buildPayload(form: NewMenuForm) {
  return {
    menuName: form.menuName,
    majooSku: form.majooSku || null,
    segment: form.segment,
    productCategoryId: form.productCategoryId || null,
    sellingPrice: Number(form.sellingPrice),
    wasteBufferMode: form.wasteBufferMode || null,
    wasteBufferValue: form.wasteBufferValue ? Number(form.wasteBufferValue) : null,
    ingredients: form.ingredients
      .filter((row) => row.ingredientId && row.quantity)
      .map((row) => ({
        sourceType: row.sourceType, // "PACKED" | "PREPARED"
        ingredientId: row.ingredientId,
        quantity: Number(row.quantity),
      })),
  };
}

export async function fetchMenus(
  search = "",
  page = 1,
  limit = 6,
  segment = ""
): Promise<PaginatedMenus> {
  const params = new URLSearchParams({
    search,
    page: String(page),
    limit: String(limit),
  });
  if (segment) params.set("segment", segment);
  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches the full menu list (no pagination) for use in dropdowns,
 * e.g. the "Select Product" picker in the Add Manual Transaction modal. */
export async function fetchAllMenus(): Promise<Menu[]> {
  const data = await fetchMenus("", 1, 1000);
  return data.items;
}

export async function createMenu(form: NewMenuForm): Promise<Menu> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function updateMenu(id: string, form: NewMenuForm): Promise<Menu> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function deleteMenu(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete menu");
  }
}

export async function resetProductsData(confirmationText: string): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message ?? "Failed to reset Products");
  return body;
}
