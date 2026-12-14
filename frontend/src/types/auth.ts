import { StaffPosition } from "./staff";

/** Permission level of a login account — separate from a staff
 * member's job title (StaffPosition). */
export type AccountRole = "OWNER" | "ADMIN" | "OPS";

export const ROLE_LABELS: Record<AccountRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  OPS: "Operasional",
};

export const ROLE_DESCRIPTIONS: Record<AccountRole, string> = {
  OWNER: "Semua menu, termasuk dashboard uang dan kelola pengguna.",
  ADMIN: "Semua menu operasional, dashboard dan laporan. Tidak bisa kelola pengguna.",
  OPS: "Menu operasional harian dan absen. Tanpa dashboard dan laporan uang.",
};

/** The staff profile linked to the logged-in account, if any. */
export interface LinkedStaff {
  id: string;
  nickname: string;
  fullName: string;
  photoUrl: string;
  position: StaffPosition;
}

/** Response of GET /api/auth/me and POST /api/auth/login. */
export interface AuthUser {
  accountId: string;
  username: string;
  displayName: string;
  role: AccountRole;
  mustChangePassword: boolean;
  staff: LinkedStaff | null;
  session: { idleMinutes: number; maxHours: number };
}

/** Kept for components that only need "who is this person" — derived
 * from AuthUser (linked staff profile, or the account's own name). */
export interface UnlockedStaff {
  id: string;
  nickname: string;
  fullName: string;
  photoUrl: string;
}
