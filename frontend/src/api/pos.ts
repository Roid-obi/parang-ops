import { API_URL } from "./config";
import { ManualSyncResult, MockPosOrder, SimulateOrderResult } from "../types/pos";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function simulateIncomingOrder(
  forceDelay = false
): Promise<SimulateOrderResult> {
  const res = await fetch(`${API_URL}/api/pos/simulate-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ forceDelay }),
  });
  return handleResponse(res);
}

export async function runManualSync(): Promise<ManualSyncResult> {
  const res = await fetch(`${API_URL}/api/pos/manual-sync`, { method: "POST" });
  return handleResponse(res);
}

export async function fetchMockOrders(limit = 8): Promise<MockPosOrder[]> {
  const res = await fetch(`${API_URL}/api/pos/mock-orders?limit=${limit}`);
  const data = await handleResponse<{ items: MockPosOrder[] }>(res);
  return data.items;
}
