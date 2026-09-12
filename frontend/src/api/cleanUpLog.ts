import { API_URL } from "./config";
import { CleanUpHistoryDay, CleanUpSession, CleanUpTask, NewCleanUpTaskForm } from "../types/cleanUpLog";

const BASE_URL = `${API_URL}/api/cleanup-tasks`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function fetchCleanUpTasks(date: string): Promise<{ date: string; items: CleanUpTask[] }> {
  const res = await fetch(`${BASE_URL}?date=${date}`);
  return handleResponse(res);
}

function buildTaskPayload(form: NewCleanUpTaskForm) {
  return {
    name: form.name,
    session: form.session,
    area: form.area,
    requiresNotes: form.requiresNotes,
    notesLabel: form.requiresNotes ? form.notesLabel || null : null,
    assignedStaff: form.assignedStaff || null,
    recurrence: form.recurrence,
    specificDate: form.recurrence === "ONE_TIME" ? form.specificDate : null,
    rangeStart: form.recurrence === "DATE_RANGE" ? form.rangeStart : null,
    rangeEnd: form.recurrence === "DATE_RANGE" ? form.rangeEnd : null,
  };
}

export async function createCleanUpTask(form: NewCleanUpTaskForm): Promise<CleanUpTask> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildTaskPayload(form)),
  });
  return handleResponse(res);
}

export async function updateCleanUpTask(id: string, form: NewCleanUpTaskForm): Promise<CleanUpTask> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildTaskPayload(form)),
  });
  return handleResponse(res);
}

export async function deleteCleanUpTask(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete task");
  }
}

/** Checks a task's box for a given date — completedBy/notes are
 * optional (notes only meaningful when the task's requiresNotes is
 * true; see CompleteTaskModal). */
export async function completeCleanUpTask(
  id: string,
  date: string,
  extra?: { completedBy?: string; notes?: string }
): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, ...extra }),
  });
  await handleResponse(res);
}

/** Unchecks a task's box for a given date. */
export async function uncompleteCleanUpTask(id: string, date: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}/complete?date=${date}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to uncomplete task");
  }
}

/** Bulk position update for drag-and-drop. */
export async function reorderCleanUpTasks(
  updates: { id: string; session: CleanUpSession; sortOrder: number }[]
): Promise<void> {
  const res = await fetch(`${BASE_URL}/reorder`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ updates }),
  });
  await handleResponse(res);
}

export async function fetchCleanUpHistory(days = 14): Promise<{ items: CleanUpHistoryDay[] }> {
  const res = await fetch(`${BASE_URL}/history?days=${days}`);
  return handleResponse(res);
}
