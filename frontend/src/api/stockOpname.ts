import { API_URL } from "./config";
import {
  CountableItem,
  CountLine,
  StockOpname,
  StockOpnameDetail,
  StockOpnameListResponse,
} from "../types/stockOpname";

const BASE_URL = `${API_URL}/api/stock-opnames`;

/** Stock moved while counting; nothing was saved. */
export class StockChangedError extends Error {}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = body.message ?? `Request failed with status ${res.status}`;
    throw res.status === 409 ? new StockChangedError(message) : new Error(message);
  }
  return res.json();
}

/** Never cached: counts are compared against this stock. */
export async function fetchCountSheet(): Promise<CountableItem[]> {
  const res = await fetch(`${BASE_URL}/sheet`, { cache: "no-store" });
  return (await handleResponse<{ items: CountableItem[] }>(res)).items;
}

export async function fetchStockOpnames(page: number): Promise<StockOpnameListResponse> {
  return handleResponse(await fetch(`${BASE_URL}?page=${page}`));
}

export async function fetchStockOpnameById(id: string): Promise<StockOpnameDetail> {
  return handleResponse(await fetch(`${BASE_URL}/${id}`));
}

export async function saveStockOpname(lines: CountLine[], note: string): Promise<StockOpname> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines, note }),
  });
  return handleResponse(res);
}
