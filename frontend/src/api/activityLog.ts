import { API_URL } from "./config";
import { PaginatedResponse } from "../types/ingredient";
import { ActivityLogEntry, ActivityLogFilterState } from "../types/activityLog";

const BASE_URL = `${API_URL}/api/activity-log`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchActivityLog(
  search: string,
  page: number,
  limit: number,
  filters: ActivityLogFilterState,
  entityId?: string
): Promise<PaginatedResponse<ActivityLogEntry>> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) params.set("search", search);
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.action) params.set("action", filters.action);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (entityId) params.set("entityId", entityId);

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

export async function fetchActivityLogEntityTypes(): Promise<string[]> {
  const res = await fetch(`${BASE_URL}/entity-types`);
  const data = await handleResponse<{ entityTypes: string[] }>(res);
  return data.entityTypes;
}
