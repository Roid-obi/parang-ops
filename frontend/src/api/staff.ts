import { API_URL } from "./config";
import { NewStaffForm, PaginatedStaff, Staff, StaffFilters } from "../types/staff";

const BASE_URL = `${API_URL}/api/staff`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchStaff(
  search = "",
  filters: Partial<StaffFilters> = {},
  page = 1,
  limit = 20
): Promise<PaginatedStaff> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  if (filters.position) params.set("position", filters.position);
  if (filters.employmentType) params.set("employmentType", filters.employmentType);
  if (filters.day) params.set("day", filters.day);

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches the full staff list (no pagination) for use in dropdowns,
 * e.g. the "Select Staff Member" picker in the Check In/Out modal. */
export async function fetchAllStaff(): Promise<Staff[]> {
  const data = await fetchStaff("", {}, 1, 1000);
  return data.items;
}

function formToBody(form: NewStaffForm) {
  return {
    fullName: form.fullName,
    nickname: form.nickname,
    position: form.position,
    employmentType: form.employmentType,
    photoUrl: form.photoUrl,
    pin: form.pin,
    schedules: form.schedules.map((s) => ({
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
  };
}

export async function createStaff(form: NewStaffForm): Promise<Staff> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(formToBody(form)),
  });
  return handleResponse(res);
}

/** Deletes the unlocked staff member's OWN account; `pin` is their
 * current PIN, re-typed to confirm. */
export async function deleteStaff(id: string, pin: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });
  await handleResponse(res);
}

/** Saves every field of the Edit Staff form. An empty `pin` keeps the
 * staff member's current PIN; `schedules` replaces the whole Flexible
 * Schedule (an empty list clears it). */
export async function updateStaff(id: string, form: NewStaffForm): Promise<Staff> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(formToBody(form)),
  });
  return handleResponse(res);
}
