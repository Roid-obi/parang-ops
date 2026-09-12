import { API_URL } from "./config";
import { UnlockedStaff } from "../types/auth";

const BASE_URL = `${API_URL}/api/auth`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function checkAuthStatus(): Promise<{ hasAnyStaff: boolean }> {
  const res = await fetch(`${BASE_URL}/status`);
  return handleResponse(res);
}

export async function verifyPin(pin: string): Promise<UnlockedStaff> {
  const res = await fetch(`${BASE_URL}/verify-pin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });
  const data = await handleResponse<{ staff: UnlockedStaff }>(res);
  return data.staff;
}
