import { StaffPosition } from "./staff";

/** Permission level of a login account — separate from a staff
 * member's job title (StaffPosition). */
export type AccountRole = "OWNER" | "ADMIN" | "OPS";

/** What an account does in the work portals. An OPS account with tasks
 * sees only those portals; OWNER and ADMIN may open all of them. */
export type AccountTask = "PURCHASING" | "RECEIVING" | "REPACK" | "PREP" | "SUPERVISOR";

export const TASK_LABELS: Record<AccountTask, string> = {
  PURCHASING: "Belanja",
  RECEIVING: "Terima barang",
  REPACK: "Repack",
  PREP: "Prep",
  SUPERVISOR: "Cek harian (TL)",
};

export const TASK_DESCRIPTIONS: Record<AccountTask, string> = {
  PURCHASING: "Mencatat nota. Melihat harga beli, tidak melihat penjualan.",
  RECEIVING: "Menghitung barang datang. Stok bertambah di sini.",
  REPACK: "Mengubah bahan mentah jadi bungkus. Tanpa harga.",
  PREP: "Membuat bahan setengah matang. Tanpa harga.",
  SUPERVISOR: "Memeriksa catatan tim, membatalkan dengan alasan, opname, dan waste.",
};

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
  tasks: AccountTask[];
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
