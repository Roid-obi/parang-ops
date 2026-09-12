import { API_URL } from "./config";
import { NewPurchaseForm, Purchase } from "../types/purchase";

const BASE_URL = `${API_URL}/api/purchases`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function createPurchase(form: NewPurchaseForm): Promise<Purchase> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      supplier: form.supplier,
      purchasedBy: form.purchasedBy,
      purchasedAt: form.purchasedAt || null,
      items: form.items.map((i) => ({
        rawIngredientId: i.rawIngredientId,
        quantity: Number(i.quantity),
        pricePerUnit: Number(i.pricePerUnit),
      })),
    }),
  });
  return handleResponse(res);
}
