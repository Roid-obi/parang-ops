import { DatabaseTab } from "../types/navigation";

/* Each page's URL is just its tab key ("/stock-list", "/products"…),
 * with Dashboard at the root. Kept as an explicit list rather than
 * trusting any path segment, so a mistyped or outdated URL lands on
 * Dashboard instead of a blank screen. */
const TABS: readonly DatabaseTab[] = [
  "belanja",
  "terima-barang",
  "kerja-repack",
  "kerja-prep",
  "cek-harian",
  "kelola-pembelian",
  "kelola-prep",
  "kelola-repack",
  "dashboard",
  "owner-dashboard",
  "sales-log",
  "ekstra-tracking",
  "ingredient-report",
  "category-list",
  "stock-list",
  "repacked-items",
  "prep-items",
  "stock-purchase",
  "repacked-stock",
  "stock-opname",
  "products",
  "suppliers",
  "preparation-log",
  "usage-log",
  "waste-log",
  "staff",
  "attendance",
  "clean-up-log",
  "activity-log",
  "users",
];

export function pathForTab(tab: DatabaseTab): string {
  return tab === "dashboard" ? "/" : `/${tab}`;
}

export function tabFromPath(pathname: string): DatabaseTab {
  const segment = pathname.replace(/^\/+|\/+$/g, "");
  return (TABS as readonly string[]).includes(segment) ? (segment as DatabaseTab) : "dashboard";
}
