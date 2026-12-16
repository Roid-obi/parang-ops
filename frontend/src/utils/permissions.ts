import { AccountRole } from "../types/auth";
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

export function canOpenTab(role: AccountRole | undefined, tab: DatabaseTab): boolean {
  const allowed = RESTRICTED_TABS[tab];
  if (!allowed) return true;
  return !!role && allowed.includes(role);
}

/** Where a role lands when the URL points at a page it can't open. OPS
 * staff land on Attendance, where the Absen buttons are. */
export function homeTabFor(role: AccountRole | undefined): DatabaseTab {
  return canOpenTab(role, "dashboard") ? "dashboard" : "attendance";
}

export function isOwner(role: AccountRole | undefined) {
  return role === "OWNER";
}
