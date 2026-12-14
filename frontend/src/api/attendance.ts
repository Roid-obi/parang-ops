import { API_URL } from "./config";
import {
  AttendanceFilters,
  AttendanceLog,
  PaginatedAttendanceLogs,
  TodayStatus,
} from "../types/attendance";

const BASE_URL = `${API_URL}/api/attendance`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchAttendanceLogs(
  search = "",
  filters: Partial<AttendanceFilters> = {},
  page = 1,
  limit = 5
): Promise<PaginatedAttendanceLogs> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters.shift) params.set("shift", filters.shift);
  if (filters.status) params.set("status", filters.status);

  const res = await fetch(`${BASE_URL}/logs?${params.toString()}`);
  return handleResponse(res);
}

export async function fetchTodayStatus(): Promise<TodayStatus> {
  const res = await fetch(`${BASE_URL}/today-status`);
  return handleResponse(res);
}

/** Check in / out the LOGGED-IN staff member — the server decides who
 * from the session, so there's nothing to send. */
export async function checkIn(): Promise<AttendanceLog> {
  const res = await fetch(`${BASE_URL}/check-in`, { method: "POST" });
  return handleResponse(res);
}

export async function checkOut(): Promise<AttendanceLog> {
  const res = await fetch(`${BASE_URL}/check-out`, { method: "POST" });
  return handleResponse(res);
}
