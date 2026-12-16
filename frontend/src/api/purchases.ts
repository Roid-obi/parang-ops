import { API_URL } from "./config";
import {
  NewPurchaseForm,
  Purchase,
  PurchaseDetail,
  PurchaseDetailsPatch,
  PurchaseListResponse,
  PurchaseStatusFilter,
} from "../types/purchase";

const BASE_URL = `${API_URL}/api/purchases`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export interface FetchPurchasesParams {
  search?: string;
  /** "YYYY-MM", or "" for every month. */
  month?: string;
  status?: PurchaseStatusFilter;
  page?: number;
  limit?: number;
}

export async function fetchPurchases(
  params: FetchPurchasesParams,
  signal?: AbortSignal
): Promise<PurchaseListResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, String(value));
  }
  return handleResponse(await fetch(`${BASE_URL}?${query}`, { signal }));
}

export async function fetchPurchaseById(id: string): Promise<PurchaseDetail> {
  return handleResponse(await fetch(`${BASE_URL}/${id}`));
}

export async function updatePurchaseDetails(
  id: string,
  patch: PurchaseDetailsPatch
): Promise<Purchase> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return handleResponse(res);
}

export async function createPurchase(form: NewPurchaseForm): Promise<Purchase> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      supplierId: form.supplierId,
      purchasedBy: form.purchasedBy,
      purchasedAt: form.purchasedAt || null,
      invoiceNo: form.invoiceNo,
      paymentMethod: form.paymentMethod,
      receiptPhoto: form.receiptPhoto || null,
      items: form.items.map((i) => ({
        rawIngredientId: i.rawIngredientId,
        quantity: Number(i.quantity),
        pricePerUnit: Number(i.pricePerUnit),
      })),
    }),
  });
  return handleResponse(res);
}
