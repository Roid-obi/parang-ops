/** Every page reachable from the sidebar. "stock-list", "stock-purchase",
 * and "repacked-stock" live under Master Data and share one page shell
 * (StockDatabasePage) with its own internal tab bar — each is a
 * distinct sidebar leaf so any of the three can be the active/
 * highlighted row. "staff" and "attendance" work the same way for
 * TeamAttendancePage's own two tabs (Team Parang roster / Attendance
 * History) — two sidebar leaves, one page instance, initialTab prop
 * decides which one's shown (see TeamAttendancePage's own comment).
 *
 * The sidebar itself (see Sidebar.tsx) groups these into five flat,
 * always-expanded sections (no collapse/toggle — that's a deliberate
 * change from this app's earlier "Inventory/Database are pure
 * toggles" pattern, per the Category List reference sidebar):
 *   Navigation: dashboard, owner-dashboard, sales-log, ekstra-tracking, ingredient-report
 *   Master Data: category-list, stock-list, repacked-items, prep-items,
 *     products, suppliers
 *   Inventory: stock-purchase, repacked-stock, preparation-log
 *   Staff: staff, attendance
 *   Operations: clean-up-log, activity-log
 *
 * "products" is the current name for what was "Recipe Management" in
 * earlier versions of this app — same underlying Menu/MenuIngredient
 * model, renamed page and nav entry only (now displayed as "Products",
 * plural, though the key is unchanged).
 *
 * "category-list" is Master Data's own two-tab page (Inventory
 * Categories / Product Categories — see pages/CategoryList.tsx). *
 * "belanja", "terima-barang", "kerja-repack", "kerja-prep" and
 * "cek-harian" are the work portals, where purchases, repacks and preps
 * are entered (see pages/portal). */
export type DatabaseTab =
  | "belanja"
  | "terima-barang"
  | "kerja-repack"
  | "kerja-prep"
  | "cek-harian"
  | "kelola-pembelian"
  | "kelola-prep"
  | "kelola-repack"
  | "dashboard"
  | "owner-dashboard"
  | "sales-log"
  | "ekstra-tracking"
  | "ingredient-report"
  | "category-list"
  | "stock-list"
  | "repacked-items"
  | "prep-items"
  | "stock-purchase"
  | "repacked-stock"
  | "stock-opname"
  | "products"
  | "suppliers"
  | "preparation-log"
  | "usage-log"
  | "waste-log"
  | "staff"
  | "attendance"
  | "clean-up-log"
  | "activity-log"
  | "users";
