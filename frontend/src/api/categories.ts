import { API_URL } from "./config";
import { PaginatedResponse } from "../types/ingredient";
import {
  CategoryFilterState,
  InventoryCategory,
  InventoryCategoryDetail,
  NewCategoryForm,
  ProductCategory,
  ProductCategoryDetail,
} from "../types/category";

const INVENTORY_BASE_URL = `${API_URL}/api/inventory-categories`;
const PRODUCT_BASE_URL = `${API_URL}/api/product-categories`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

/* ------------------------------------------------------------------ */
/* Inventory Categories                                                */
/* ------------------------------------------------------------------ */

export async function fetchInventoryCategories(
  search = "",
  page = 1,
  limit = 20,
  filters?: CategoryFilterState
): Promise<PaginatedResponse<InventoryCategory>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.inventoryType) params.set("inventoryType", filters.inventoryType);
  if (filters?.status.length) params.set("status", filters.status.join(","));

  const res = await fetch(`${INVENTORY_BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches every Inventory Category matching the current search/
 * filters (no pagination) — used to export the entire filtered list. */
export async function fetchAllInventoryCategories(
  search = "",
  filters?: CategoryFilterState
): Promise<InventoryCategory[]> {
  const data = await fetchInventoryCategories(search, 1, 1000, filters);
  return data.items;
}

/** Distinct Inventory Type values already in use, for the Add New
 * Category modal's dropdown-plus-add-new control. */
export async function fetchInventoryCategoryTypes(): Promise<string[]> {
  const res = await fetch(`${INVENTORY_BASE_URL}/types`);
  const data = await handleResponse<{ types: string[] }>(res);
  return data.types;
}

/** Powers the Inventory Category Detail modal — `itemSearch` narrows
 * the bundled item list to the modal's own "Search items..." box. */
export async function fetchInventoryCategoryById(
  id: string,
  itemSearch = ""
): Promise<InventoryCategoryDetail> {
  const params = itemSearch ? `?search=${encodeURIComponent(itemSearch)}` : "";
  const res = await fetch(`${INVENTORY_BASE_URL}/${id}${params}`);
  return handleResponse(res);
}

export async function createInventoryCategory(
  form: NewCategoryForm
): Promise<InventoryCategory> {
  const res = await fetch(INVENTORY_BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      inventoryType: form.inventoryType,
      name: form.name,
      description: form.description || null,
      status: form.status,
    }),
  });
  return handleResponse(res);
}

export async function updateInventoryCategory(
  id: string,
  form: NewCategoryForm
): Promise<InventoryCategory> {
  const res = await fetch(`${INVENTORY_BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      inventoryType: form.inventoryType,
      name: form.name,
      description: form.description || null,
      status: form.status,
    }),
  });
  return handleResponse(res);
}

export async function deleteInventoryCategory(id: string): Promise<void> {
  const res = await fetch(`${INVENTORY_BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete inventory category");
  }
}

/* ------------------------------------------------------------------ */
/* Product Categories                                                  */
/* ------------------------------------------------------------------ */

export async function fetchProductCategories(
  search = "",
  page = 1,
  limit = 20,
  status?: CategoryFilterState["status"]
): Promise<PaginatedResponse<ProductCategory>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (status?.length) params.set("status", status.join(","));

  const res = await fetch(`${PRODUCT_BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

export async function fetchAllProductCategories(
  search = "",
  status?: CategoryFilterState["status"]
): Promise<ProductCategory[]> {
  const data = await fetchProductCategories(search, 1, 1000, status);
  return data.items;
}

/** Every Active Product Category, for the New/Edit Product modal's
 * optional "Product Category" dropdown — Inactive categories aren't
 * offered for newly-tagged products, though a product already tagged
 * with one that's since gone Inactive keeps showing it. */
export async function fetchActiveProductCategories(): Promise<ProductCategory[]> {
  return fetchAllProductCategories("", ["ACTIVE"]);
}

export async function fetchProductCategoryById(
  id: string,
  productSearch = ""
): Promise<ProductCategoryDetail> {
  const params = productSearch ? `?search=${encodeURIComponent(productSearch)}` : "";
  const res = await fetch(`${PRODUCT_BASE_URL}/${id}${params}`);
  return handleResponse(res);
}

export async function createProductCategory(form: NewCategoryForm): Promise<ProductCategory> {
  const res = await fetch(PRODUCT_BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: form.name,
      description: form.description || null,
      status: form.status,
    }),
  });
  return handleResponse(res);
}

export async function updateProductCategory(
  id: string,
  form: NewCategoryForm
): Promise<ProductCategory> {
  const res = await fetch(`${PRODUCT_BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: form.name,
      description: form.description || null,
      status: form.status,
    }),
  });
  return handleResponse(res);
}

export async function deleteProductCategory(id: string): Promise<void> {
  const res = await fetch(`${PRODUCT_BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete product category");
  }
}

/** Resets BOTH Inventory and Product Categories — Category List is one
 * menu with two tabs, so its single Reset button resets the whole
 * thing (see resetCategoryListData's own comment in the controller). */
export async function resetCategoryListData(
  confirmationText: string
): Promise<{ message: string }> {
  const res = await fetch(`${INVENTORY_BASE_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText }),
  });
  return handleResponse(res);
}
