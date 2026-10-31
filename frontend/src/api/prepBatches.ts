import { API_URL } from "./config";
import { PrepBatch, PrepBatchForm } from "../types/prepLog";

const BASE_URL = `${API_URL}/api/prep-batches`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

/** One month's batches in order. `month` is 1–12. */
export async function fetchPrepBatches(year: number, month: number): Promise<PrepBatch[]> {
  const params = new URLSearchParams({ year: String(year), month: String(month) });
  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** The batch number is assigned server-side (highest this month + 1). */
export async function createPrepBatch(
  year: number,
  month: number,
  form: PrepBatchForm
): Promise<PrepBatch> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ year, month, ...form }),
  });
  return handleResponse(res);
}

export async function updatePrepBatch(id: string, form: PrepBatchForm): Promise<PrepBatch> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(form),
  });
  return handleResponse(res);
}

export async function deletePrepBatch(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete batch");
  }
}
