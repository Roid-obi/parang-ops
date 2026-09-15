import { API_URL } from "./config";
import { LedgerCategory, LedgerResponse, MovementSummary } from "../types/ingredientMovement";

const BASE_URL = `${API_URL}/api/reports/ingredient-movement`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.details ?? body.error ?? body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchMovementSummary(startDate: string, endDate: string): Promise<MovementSummary> {
  const res = await fetch(`${BASE_URL}/summary?startDate=${startDate}&endDate=${endDate}`);
  return handleResponse(res);
}

export interface FetchLedgerParams {
  startDate: string;
  endDate: string;
  category?: LedgerCategory;
  search?: string;
  page?: number;
  pageSize?: number;
}

export async function fetchMovementLedger(params: FetchLedgerParams): Promise<LedgerResponse> {
  const query = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  if (params.category) query.set("category", params.category);
  if (params.search) query.set("search", params.search);
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));

  const res = await fetch(`${BASE_URL}/ledger?${query.toString()}`);
  return handleResponse(res);
}
