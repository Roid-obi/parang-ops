import { API_URL } from "./config";
import { PaginatedResponse } from "../types/ingredient";
import {
  NewSupplierForm,
  Supplier,
  SupplierDetail,
  SupplierFilterOptions,
  SupplierFilterState,
} from "../types/supplier";

const BASE_URL = `${API_URL}/api/suppliers`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchSuppliers(
  search = "",
  page = 1,
  limit = 20,
  filters?: SupplierFilterState
): Promise<PaginatedResponse<Supplier>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters?.status.length) params.set("status", filters.status.join(","));
  if (filters?.contactPerson) params.set("contactPerson", filters.contactPerson);
  if (filters?.inventoryType) params.set("inventoryType", filters.inventoryType);
  if (filters?.category) params.set("category", filters.category);

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Every Supplier matching the current search/filters (no pagination)
 * — used to export the entire filtered list. */
export async function fetchAllSuppliers(
  search = "",
  filters?: SupplierFilterState
): Promise<Supplier[]> {
  const data = await fetchSuppliers(search, 1, 1000, filters);
  return data.items;
}

export async function fetchSupplierFilterOptions(): Promise<SupplierFilterOptions> {
  const res = await fetch(`${BASE_URL}/filter-options`);
  return handleResponse(res);
}

export async function fetchSupplierById(id: string, itemSearch = ""): Promise<SupplierDetail> {
  const params = itemSearch ? `?search=${encodeURIComponent(itemSearch)}` : "";
  const res = await fetch(`${BASE_URL}/${id}${params}`);
  return handleResponse(res);
}

function buildPayload(form: NewSupplierForm) {
  return {
    supplierName: form.supplierName,
    contactPerson: form.contactPerson || null,
    phone: form.phone || null,
    notes: form.notes || null,
    status: form.status,
    stockItemIds: form.stockItemIds,
  };
}

export async function createSupplier(form: NewSupplierForm): Promise<Supplier> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function updateSupplier(id: string, form: NewSupplierForm): Promise<Supplier> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(form)),
  });
  return handleResponse(res);
}

export async function deleteSupplier(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete supplier");
  }
}

export async function resetSuppliersData(confirmationText: string): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText }),
  });
  return handleResponse(res);
}
