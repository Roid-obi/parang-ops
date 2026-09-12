import { API_URL } from "./config";
import { NewPackedStockForm, PackedStock } from "../types/packedStock";
import { PaginatedResponse } from "../types/ingredient";
import { UsageHistoryEntry } from "../types/rawIngredientStock";

const BASE_URL = `${API_URL}/api/packed-stocks`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchPackedStocks(
  search = "",
  page = 1,
  limit = 6
): Promise<PaginatedResponse<PackedStock>> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches every repacked stock item matching the current search (no
 * pagination) — used to export the entire filtered list rather than
 * just the current page's cards. */
export async function fetchAllPackedStocks(search = ""): Promise<PackedStock[]> {
  const data = await fetchPackedStocks(search, 1, 1000);
  return data.items;
}

/** The detail modal's Usage History panel — the repacking run that
 * created these packs, plus everything that has drawn them down since,
 * as one signed timeline in packs. */
export async function fetchPackedStockUsageHistory(
  id: string,
  limit = 20
): Promise<UsageHistoryEntry[]> {
  const res = await fetch(`${BASE_URL}/${id}/usage-history?limit=${limit}`);
  const data = await handleResponse<{ items: UsageHistoryEntry[] }>(res);
  return data.items;
}

export async function createPackedStock(form: NewPackedStockForm): Promise<PackedStock> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // packName / sourceIngredientId / weightPerPack / weightUnit are
    // deliberately NOT sent — the server derives all four from
    // repackedItemId so a run can't contradict its own definition.
    body: JSON.stringify({
      repackedItemId: form.repackedItemId,
      qty: Number(form.qty),
      packedBy: form.repackedBy,
      packedAt: form.repackedAt || null,
    }),
  });
  return handleResponse(res);
}

export async function updatePackedStock(
  id: string,
  packName: string
): Promise<PackedStock> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ packName }),
  });
  return handleResponse(res);
}

export async function deletePackedStock(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete repacked stock");
  }
}
