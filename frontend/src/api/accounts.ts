import { API_URL } from "./config";
import { AccountRole, AccountTask } from "../types/auth";
import { StaffPosition } from "../types/staff";

const BASE_URL = `${API_URL}/api/accounts`;

export interface AccountStaff {
  id: string;
  nickname: string;
  fullName: string;
  position: StaffPosition;
  photoUrl?: string;
}

export interface Account {
  id: string;
  username: string;
  displayName: string;
  role: AccountRole;
  tasks: AccountTask[];
  isActive: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  activeSessions: number;
  staff: AccountStaff | null;
}

export interface AccountList {
  items: Account[];
  staffWithoutAccount: AccountStaff[];
}

export interface AuthEvent {
  id: string;
  type:
    | "LOGIN_SUCCESS"
    | "LOGIN_FAILED"
    | "ACCOUNT_LOCKED"
    | "LOGOUT"
    | "PASSWORD_CHANGED"
    | "PASSWORD_RESET"
    | "SESSIONS_REVOKED";
  username: string;
  actorName: string | null;
  ip: string | null;
  createdAt: string;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message ?? `Permintaan gagal (status ${res.status}).`);
  return body as T;
}

export async function fetchAccounts(): Promise<AccountList> {
  return handleResponse(await fetch(BASE_URL, { cache: "no-store" }));
}

export async function fetchAuthEvents(limit = 50): Promise<AuthEvent[]> {
  const data = await handleResponse<{ items: AuthEvent[] }>(
    await fetch(`${BASE_URL}/auth-events?limit=${limit}`, { cache: "no-store" })
  );
  return data.items;
}

export interface NewAccountInput {
  username: string;
  role: AccountRole;
  tasks: AccountTask[];
  staffId: string | null;
  displayName?: string;
}

export async function createAccount(
  input: NewAccountInput
): Promise<{ account: Account; temporaryPassword: string }> {
  return handleResponse(
    await fetch(BASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
  );
}

export async function updateAccount(
  id: string,
  patch: Partial<Pick<Account, "username" | "displayName" | "role" | "tasks" | "isActive">> & { staffId?: string | null }
): Promise<Account> {
  const data = await handleResponse<{ account: Account }>(
    await fetch(`${BASE_URL}/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
  );
  return data.account;
}

export async function resetAccountPassword(id: string): Promise<string> {
  const data = await handleResponse<{ temporaryPassword: string }>(
    await fetch(`${BASE_URL}/${id}/reset-password`, { method: "POST" })
  );
  return data.temporaryPassword;
}

export async function revokeAccountSessions(id: string): Promise<void> {
  await handleResponse(await fetch(`${BASE_URL}/${id}/revoke-sessions`, { method: "POST" }));
}
