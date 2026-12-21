import { AccountRole, AccountTask } from "../types/auth";
import { DatabaseTab } from "../types/navigation";

/**
 * Which pages each role may open. This only shapes the UI (sidebar,
 * redirects) — the server enforces the same rules with 403 on the API,
 * so hiding a menu is never the only protection.
 *
 * Pages not listed are open to every logged-in account.
 */
const RESTRICTED_TABS: Partial<Record<DatabaseTab, AccountRole[]>> = {
  // Money figures: /api/dashboard, /api/analytics, ingredient-movement report.
  dashboard: ["OWNER", "ADMIN"],
  "ingredient-report": ["OWNER", "ADMIN"],
  // /api/owner-dashboard.
  "owner-dashboard": ["OWNER"],
  // Account management: /api/accounts.
  users: ["OWNER"],
};

/** Work portals and the task each one belongs to. */
const PORTAL_TASKS: Partial<Record<DatabaseTab, AccountTask>> = {
  belanja: "PURCHASING",
  "terima-barang": "RECEIVING",
  "kerja-repack": "REPACK",
  "kerja-prep": "PREP",
  "cek-harian": "SUPERVISOR",
};

/** Management views. Purchases carry prices, so they stay with OWNER and
 * ADMIN; a supervisor (TL) may follow prep and repack. */
const MANAGE_TABS: Partial<Record<DatabaseTab, AccountTask | null>> = {
  "kelola-pembelian": null,
  "kelola-prep": "SUPERVISOR",
  "kelola-repack": "SUPERVISOR",
};

/** What an OPS account with tasks may open besides its portals. */
const TASK_ACCOUNT_TABS: DatabaseTab[] = ["attendance", "clean-up-log"];
const SUPERVISOR_TABS: DatabaseTab[] = ["stock-opname", "waste-log", "usage-log"];

/** The part of a logged-in account that decides what it may open. */
export interface Access {
  role: AccountRole;
  tasks: AccountTask[];
}

export function canOpenTab(access: Access | null, tab: DatabaseTab): boolean {
  if (!access) return false;
  const { role, tasks } = access;
  const task = PORTAL_TASKS[tab];
  if (task) return role !== "OPS" || tasks.includes(task);
  if (tab in MANAGE_TABS) {
    const needed = MANAGE_TABS[tab];
    return role !== "OPS" || (needed != null && tasks.includes(needed));
  }
  if (role === "OPS" && tasks.length > 0) {
    return TASK_ACCOUNT_TABS.includes(tab) || (tasks.includes("SUPERVISOR") && SUPERVISOR_TABS.includes(tab));
  }
  return RESTRICTED_TABS[tab]?.includes(role) ?? true;
}

/** Where an account lands when the URL points at a page it can't open: its
 * first portal, else the dashboard, else Attendance with the Absen buttons. */
export function homeTabFor(access: Access | null): DatabaseTab {
  const portals = Object.keys(PORTAL_TASKS) as DatabaseTab[];
  const own = portals.find((tab) => access?.tasks.includes(PORTAL_TASKS[tab]!));
  // A supervisor's day starts at the check list, whatever else they may do.
  if (access?.tasks.includes("SUPERVISOR")) return "cek-harian";
  return own ?? (canOpenTab(access, "dashboard") ? "dashboard" : "attendance");
}

export function isOwner(role: AccountRole | undefined) {
  return role === "OWNER";
}
