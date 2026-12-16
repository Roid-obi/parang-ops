import { useEffect, useState } from "react";
import { pathForTab } from "../utils/tabRoutes";
import { BREAKPOINTS, useMediaQuery } from "../hooks/useMediaQuery";
import {
  Gauge,
  LayoutGrid,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutList,
  List,
  Boxes,
  Layers,
  ChefHat,
  Truck,
  ShoppingCart,
  Package,
  ClipboardCheck,
  ClipboardList,
  Users,
  Fingerprint,
  Brush,
  LogOut,
  Snowflake,
  Trash2,
  Coffee,
  FileBarChart2,
  History,
  ListPlus,
  Menu,
  X,
  UserCog,
  KeyRound,
} from "lucide-react";
import { DatabaseTab } from "../types/navigation";
import { useAuth } from "../context/AuthContext";
import { canOpenTab } from "../utils/permissions";
import { ROLE_LABELS } from "../types/auth";
import ChangePasswordModal from "./auth/ChangePasswordModal";

interface SidebarProps {
  activePage: string;
  /** Called with the target page when a leaf item is clicked. Optional
   * so Sidebar still renders fine as a static preview if no handler is
   * passed. */
  onNavigate?: (page: DatabaseTab) => void;
}

const COLLAPSE_STORAGE_KEY = "parang-sidebar-collapsed";

/** One functional (navigable) leaf. Used both for the expanded tree's
 * groups below and the collapsed icon rail (ALL_LEAVES). */
interface Leaf {
  key: DatabaseTab;
  icon: React.ReactNode;
  label: string;
}

/**
 * Five flat, always-expanded sections — Navigation, Master Data,
 * Inventory, Staff, Operations — per the Category List reference
 * sidebar. This replaces the earlier "Inventory/Database are pure
 * toggles" pattern (nested, collapsible groups): every reference
 * screenshot for Category List shows these as plain section labels
 * with no chevron/expand affordance, so all leaves are always visible
 * — no open/close state needed for groups anymore, only for the
 * whole sidebar's collapsed-icon-rail mode (still supported, see
 * `collapsed` below).
 */
const NAVIGATION_LEAVES: Leaf[] = [
  { key: "dashboard", icon: <LayoutGrid className="w-4 h-4" />, label: "Dashboard" },
  { key: "owner-dashboard", icon: <Gauge className="w-4 h-4" />, label: "Dashboard Owner" },
  { key: "sales-log", icon: <FileText className="w-4 h-4" />, label: "Sales Log" },
  { key: "ekstra-tracking", icon: <ListPlus className="w-4 h-4" />, label: "Ekstra Tracking" },
  { key: "ingredient-report", icon: <FileBarChart2 className="w-4 h-4" />, label: "Ingredient Report" },
];

const MASTER_DATA_LEAVES: Leaf[] = [
  { key: "category-list", icon: <LayoutList className="w-4 h-4" />, label: "Category List" },
  { key: "stock-list", icon: <List className="w-4 h-4" />, label: "Stock List" },
  { key: "repacked-items", icon: <Boxes className="w-4 h-4" />, label: "Repacked Items" },
  { key: "prep-items", icon: <Layers className="w-4 h-4" />, label: "Prep Items" },
];

const MASTER_DATA_TAIL_LEAVES: Leaf[] = [
  { key: "products", icon: <ChefHat className="w-4 h-4" />, label: "Products" },
  { key: "suppliers", icon: <Truck className="w-4 h-4" />, label: "Suppliers" },
];

const INVENTORY_LEAVES: Leaf[] = [
  { key: "stock-purchase", icon: <ShoppingCart className="w-4 h-4" />, label: "Stock Purchases" },
  { key: "repacked-stock", icon: <Package className="w-4 h-4" />, label: "Repacked Stock" },
  { key: "stock-opname", icon: <ClipboardCheck className="w-4 h-4" />, label: "Stok Opname" },
  { key: "preparation-log", icon: <ClipboardList className="w-4 h-4" />, label: "Preparation Log" },
  { key: "usage-log", icon: <Coffee className="w-4 h-4" />, label: "Usage Log" },
  { key: "waste-log", icon: <Trash2 className="w-4 h-4" />, label: "Waste Log" },
];

const STAFF_LEAVES: Leaf[] = [
  { key: "staff", icon: <Users className="w-4 h-4" />, label: "Staff" },
  { key: "attendance", icon: <Fingerprint className="w-4 h-4" />, label: "Attendance" },
  { key: "users", icon: <UserCog className="w-4 h-4" />, label: "Pengguna" },
];

const OPERATIONS_LEAVES: Leaf[] = [
  { key: "clean-up-log", icon: <Brush className="w-4 h-4" />, label: "Clean-up Log" },
  { key: "activity-log", icon: <History className="w-4 h-4" />, label: "Activity Log" },
];

/** Every navigable (non-inert) leaf, flattened in the same order as
 * the expanded groups below — used for the collapsed icon rail, which
 * has no room to print group labels. */
const ALL_LEAVES: Leaf[] = [
  ...NAVIGATION_LEAVES,
  ...MASTER_DATA_LEAVES,
  ...MASTER_DATA_TAIL_LEAVES,
  ...INVENTORY_LEAVES,
  ...STAFF_LEAVES,
  ...OPERATIONS_LEAVES,
];

/**
 * The app shell's collapsible sidebar (design_system.md §6) — built
 * once here, every page inherits it automatically since they all
 * already render <Sidebar activePage=... onNavigate=... />; nothing
 * about this component's external props changed, so no page needed
 * touching for this upgrade.
 *
 * Expanded (~216px): five flat sections (Navigation, Master Data,
 * Inventory, Staff, Operations), always fully visible — see this
 * file's own comment above SECTION_LEAVES for why groups are no
 * longer collapsible. Collapsed (~64px): an icon-only rail with hover
 * tooltips, flattening every functional leaf into one list (inert
 * placeholders are omitted there — nothing to navigate to).
 *
 * Collapse state persists in localStorage (design_system.md's
 * "browser storage or a user-preference field" — this app has no user
 * accounts to hang a preference field off of, so browser storage it
 * is). That preference only applies from lg up: tablets (md–lg) always
 * get the icon rail, and phones (< md) get an off-canvas drawer opened
 * from a small top bar this component also renders.
 */
export default function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const { lock, user } = useAuth();
  // Menu items this account's role can't open are hidden. The server
  // refuses those pages anyway (403); hiding them just avoids dead ends.
  const allow = (leaf: Leaf) => canOpenTab(user?.role, leaf.key);
  const [changingPassword, setChangingPassword] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [userCollapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, String(userCollapsed));
    } catch {
      // Private browsing / storage disabled — collapse state just
      // won't persist across reloads, not worth failing over.
    }
  }, [userCollapsed]);

  // Responsive shell:
  //   < md  (phone)  — hidden off-canvas drawer, opened from the mobile
  //                    top bar's hamburger; always the expanded tree.
  //   md–lg (tablet) — forced icon rail, no toggle (no room for 216px).
  //   ≥ lg  (desktop)— unchanged: the user's own collapse preference.
  const isMd = useMediaQuery(BREAKPOINTS.md);
  const isLg = useMediaQuery(BREAKPOINTS.lg);
  const collapsed = isMd && (!isLg || userCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerOpen = mobileOpen && !isMd;

  const go = (key: DatabaseTab) => {
    setMobileOpen(false);
    onNavigate?.(key);
  };

  // Rotating/resizing up to tablet width closes the drawer for good.
  useEffect(() => {
    if (isMd) setMobileOpen(false);
  }, [isMd]);

  // While the drawer is open: Escape closes it, the page behind it
  // doesn't scroll.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  const activeLabel = ALL_LEAVES.find((l) => l.key === activePage)?.label ?? "Parang Ops";

  return (
    <>
      {/* Phone-only top bar: hamburger + current page name. */}
      <header className="md:hidden sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-parang-divider bg-white px-4">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="-ml-1.5 p-1.5 rounded-md text-parang-neutral hover:bg-gray-100"
          aria-label="Open menu"
          aria-expanded={drawerOpen}
        >
          <Menu className="w-5 h-5" />
        </button>
        <p className="min-w-0 truncate font-semibold text-parang-text">{activeLabel}</p>
      </header>

      {/* Phone-only backdrop behind the open drawer. */}
      <div
        className={`md:hidden fixed inset-0 z-[65] bg-black/40 transition-opacity duration-200 ${
          drawerOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

    <aside
      className={`shrink-0 bg-parang-sidebar text-parang-text flex flex-col border-r border-parang-divider overflow-hidden
        fixed inset-y-0 left-0 z-[70] h-[100dvh] w-[260px] max-w-[85vw] transition-[width,transform] duration-200 ease-in-out
        md:sticky md:top-0 md:z-auto md:h-screen md:max-w-none md:translate-x-0 ${
        drawerOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
      } ${collapsed ? "md:w-16" : "md:w-[216px]"}`}
      aria-hidden={!isMd && !drawerOpen ? true : undefined}
    >
      {/* Brand + collapse toggle */}
      <div className={`pt-6 pb-5 flex items-center ${collapsed ? "px-3 justify-center" : "px-5 justify-between"}`}>
        <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? "hidden" : ""}`}>
          {logoFailed ? (
            <Snowflake className="w-9 h-9 text-parang-text shrink-0" strokeWidth={1.75} />
          ) : (
            /* Height-driven with `w-auto` so the mark keeps its own
               aspect ratio whatever the asset's dimensions are — never
               squared off by a fixed w/h pair. */
            <img
              src="/logo-parang-hitam.png"
              alt="Parang Ops"
              className="h-9 w-auto object-contain shrink-0"
              onError={() => setLogoFailed(true)}
            />
          )}
          <p className="min-w-0 whitespace-nowrap font-bold leading-tight text-parang-text text-base">
            Parang Ops
          </p>
        </div>

        {!isMd ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-md text-parang-subtle hover:text-parang-text hover:bg-gray-100 shrink-0"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : isLg ? (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-md text-parang-subtle hover:text-parang-text hover:bg-gray-100 shrink-0"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        ) : null}
      </div>

      {collapsed ? (
        /* --- Collapsed: flat icon rail, hover tooltips --- */
        <nav className="flex-1 px-2.5 mt-1 space-y-1 overflow-y-auto no-scrollbar">
          {ALL_LEAVES.filter(allow).map((leaf) => (
            <CollapsedNavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}
        </nav>
      ) : (
        /* --- Expanded: five flat, always-visible sections --- */
        <nav className="flex-1 px-3.5 mt-1 space-y-0.5 text-sm overflow-y-auto no-scrollbar">
          <SectionLabel>Navigation</SectionLabel>
          {NAVIGATION_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}

          <SectionDivider />
          <SectionLabel>Master Data</SectionLabel>
          {MASTER_DATA_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}
          {MASTER_DATA_TAIL_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}

          <SectionDivider />
          <SectionLabel>Inventory</SectionLabel>
          {INVENTORY_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}

          <SectionDivider />
          <SectionLabel>Staff</SectionLabel>
          {STAFF_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}

          <SectionDivider />
          <SectionLabel>Operations</SectionLabel>
          {OPERATIONS_LEAVES.filter(allow).map((leaf) => (
            <NavItem
              key={leaf.key}
              icon={leaf.icon}
              label={leaf.label}
              active={activePage === leaf.key}
              href={pathForTab(leaf.key)}
              onClick={() => go(leaf.key)}
            />
          ))}
        </nav>
      )}

      {/* Footer */}
      <div className={`py-4 border-t border-parang-divider space-y-0.5 text-sm ${collapsed ? "px-2.5" : "px-3.5"}`}>
        {collapsed ? (
          <>
            <CollapsedNavItem
              icon={<KeyRound className="w-4 h-4" />}
              label="Ganti password"
              onClick={() => setChangingPassword(true)}
            />
            <CollapsedNavItem
              icon={<LogOut className="w-4 h-4" />}
              label={`Keluar (${user?.displayName ?? ""})`}
              onClick={lock}
            />
          </>
        ) : (
          <>
            {user && (
              <div className="px-3 pb-2 min-w-0">
                <p className="truncate font-semibold text-parang-text" title={user.displayName}>
                  {user.displayName}
                </p>
                <p className="truncate text-xs text-parang-subtle">
                  {user.username} · {ROLE_LABELS[user.role]}
                </p>
              </div>
            )}
            <NavItem
              icon={<KeyRound className="w-4 h-4" />}
              label="Ganti password"
              onClick={() => setChangingPassword(true)}
            />
            <NavItem icon={<LogOut className="w-4 h-4" />} label="Keluar" onClick={lock} />
          </>
        )}
      </div>
      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </aside>
    </>
  );
}

/** Small uppercase group label — "Navigation" was always styled this
 * way; every other group now matches it instead of being a clickable
 * toggle button. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pb-1.5 pt-3 text-[10px] font-semibold tracking-widest text-parang-subtle uppercase">
      {children}
    </p>
  );
}

/** Hairline separator between sections, matching the reference
 * sidebar's thin rules between groups. */
function SectionDivider() {
  return <div className="my-2 border-t border-parang-divider" />;
}

/** Plain left-click navigates in-app (no reload); a modified click on a
 * real URL is left to the browser (new tab / new window). */
function handleNavClick(e: React.MouseEvent, href: string | undefined, onClick?: () => void) {
  if (href && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) return;
  e.preventDefault();
  onClick?.();
}

function NavItem({
  icon,
  label,
  active = false,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  /** The page's real URL, so Ctrl/Cmd-click and middle-click open it in
   * a new browser tab. Omitted for actions (Log Out). */
  href?: string;
  onClick?: () => void;
}) {
  return (
    <a
      href={href ?? "#"}
      onClick={(e) => handleNavClick(e, href, onClick)}
      title={label}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors min-w-0 ${
        active
          ? "bg-accent-primary/10 text-accent-primary font-semibold"
          : "hover:bg-gray-50 text-parang-neutral"
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </a>
  );
}

/** Collapsed-rail icon button — tinted rounded square around the icon
 * when active (design_system.md §6's "Active item indicator" row for
 * the collapsed state), plus a small hover tooltip showing the label
 * since there's no room to print it inline. */
function CollapsedNavItem({
  icon,
  label,
  active = false,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  /** The page's real URL, so Ctrl/Cmd-click and middle-click open it in
   * a new browser tab. Omitted for actions (Log Out). */
  href?: string;
  onClick?: () => void;
}) {
  return (
    <div className="relative group">
      <a
        href={href ?? "#"}
        onClick={(e) => handleNavClick(e, href, onClick)}
        className={`flex items-center justify-center w-10 h-10 mx-auto rounded-lg transition-colors ${
          active
            ? "bg-accent-primary/10 text-accent-primary"
            : "hover:bg-gray-50 text-parang-neutral"
        }`}
        aria-label={label}
      >
        {icon}
      </a>
      <span className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2 whitespace-nowrap bg-parang-textDeep text-white text-xs font-medium px-2.5 py-1.5 rounded-md opacity-0 group-hover:opacity-100 transition-opacity z-50">
        {label}
      </span>
    </div>
  );
}
