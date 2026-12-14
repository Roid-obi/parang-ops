import { API_URL } from "./config";
import { AuthUser } from "../types/auth";

const BASE_URL = `${API_URL}/api/auth`;

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(body.message ?? `Permintaan gagal (status ${res.status}).`, res.status, body.code);
  }
  return body as T;
}

export async function login(username: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${BASE_URL}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return handleResponse(res);
}

export async function logout(): Promise<void> {
  const res = await fetch(`${BASE_URL}/logout`, { method: "POST" });
  await handleResponse(res);
}

/** Current account; also keeps the session's idle timer alive. */
export async function fetchMe(): Promise<AuthUser> {
  const res = await fetch(`${BASE_URL}/me`, { cache: "no-store" });
  const data = await handleResponse<{ user: AuthUser }>(res);
  return data.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<AuthUser> {
  const res = await fetch(`${BASE_URL}/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await handleResponse<{ user: AuthUser }>(res);
  return data.user;
}
