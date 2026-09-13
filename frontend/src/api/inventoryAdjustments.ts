import { API_URL } from "./config";
import { 
  AdjustmentCategory, 
  InventoryAdjustment, 
  CreateAdjustmentParams 
} from "../types/inventoryAdjustment";

const BASE_URL = `${API_URL}/api/inventory-adjustments`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.details ?? body.error ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchAdjustments(category: AdjustmentCategory): Promise<InventoryAdjustment[]> {
  const res = await fetch(`${BASE_URL}?category=${category}`);
  return handleResponse(res);
}

export async function createAdjustment(params: CreateAdjustmentParams): Promise<InventoryAdjustment> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return handleResponse(res);
}

export async function deleteAdjustment(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.details ?? body.error ?? "Failed to delete adjustment");
  }
}
