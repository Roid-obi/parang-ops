import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import LoginScreen from "./components/auth/LoginScreen";
import ForcedPasswordChange from "./components/auth/ForcedPasswordChange";
import NetworkActivityBar from "./components/NetworkActivityBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { PageActivityProvider } from "./context/PageActivityContext";
import { DatabaseTab } from "./types/navigation";
import { pathForTab, tabFromPath } from "./utils/tabRoutes";
import { canOpenTab, homeTabFor } from "./utils/permissions";

/* Each page is its own chunk, so the first load only downloads the
 * page you land on. The rest are fetched in the background once the
 * app is unlocked (see preloadAllPages), so switching tabs never waits
 * on a download. */
const pageLoaders = {
  SalesLogPage: () => import("./pages/SalesLog"),
  EkstraTrackingPage: () => import("./pages/EkstraTracking"),
  CategoryListPage: () => import("./pages/CategoryList"),
  RawIngredientsPage: () => import("./pages/RawIngredients"),
  RepackedItemsPage: () => import("./pages/RepackedItems"),
  PrepItemsPage: () => import("./pages/PrepItems"),
  ProductsPage: () => import("./pages/Products"),
  SuppliersPage: () => import("./pages/Suppliers"),
  PreparationLogPage: () => import("./pages/PreparationLog"),
  TeamAttendancePage: () => import("./pages/TeamAttendance"),
  CleanUpLogPage: () => import("./pages/CleanUpLog"),
  ActivityLogPage: () => import("./pages/ActivityLog"),
  DashboardPage: () => import("./pages/Dashboard"),
  UsageLogPage: () => import("./pages/UsageLog"),
  WasteLogPage: () => import("./pages/WasteLog"),
  IngredientMovementReportPage: () => import("./pages/IngredientMovementReport"),
  UsersPage: () => import("./pages/Users"),
  OwnerDashboardPage: () => import("./pages/OwnerDashboard"),
  StockOpnamePage: () => import("./pages/StockOpname"),
  PurchasingPortal: () => import("./pages/portal/PurchasingPortal"),
  ReceivingPortal: () => import("./pages/portal/ReceivingPortal"),
  JobPortal: () => import("./pages/portal/JobPortal"),
  SupervisorPortal: () => import("./pages/portal/SupervisorPortal"),
  PurchasingManagement: () => import("./pages/manage/PurchasingManagement"),
  JobManagement: () => import("./pages/manage/JobManagement"),
};
const SalesLogPage = lazy(pageLoaders.SalesLogPage);
const EkstraTrackingPage = lazy(pageLoaders.EkstraTrackingPage);
const CategoryListPage = lazy(pageLoaders.CategoryListPage);
const RawIngredientsPage = lazy(pageLoaders.RawIngredientsPage);
const RepackedItemsPage = lazy(pageLoaders.RepackedItemsPage);
const PrepItemsPage = lazy(pageLoaders.PrepItemsPage);
const ProductsPage = lazy(pageLoaders.ProductsPage);
const SuppliersPage = lazy(pageLoaders.SuppliersPage);
const PreparationLogPage = lazy(pageLoaders.PreparationLogPage);
const TeamAttendancePage = lazy(pageLoaders.TeamAttendancePage);
const CleanUpLogPage = lazy(pageLoaders.CleanUpLogPage);
const ActivityLogPage = lazy(pageLoaders.ActivityLogPage);
const DashboardPage = lazy(pageLoaders.DashboardPage);
const UsageLogPage = lazy(pageLoaders.UsageLogPage);
const WasteLogPage = lazy(pageLoaders.WasteLogPage);
const IngredientMovementReportPage = lazy(pageLoaders.IngredientMovementReportPage);
const UsersPage = lazy(pageLoaders.UsersPage);
const OwnerDashboardPage = lazy(pageLoaders.OwnerDashboardPage);
const StockOpnamePage = lazy(pageLoaders.StockOpnamePage);
const PurchasingPortal = lazy(pageLoaders.PurchasingPortal);
const ReceivingPortal = lazy(pageLoaders.ReceivingPortal);
const JobPortal = lazy(pageLoaders.JobPortal);
const SupervisorPortal = lazy(pageLoaders.SupervisorPortal);
const PurchasingManagement = lazy(pageLoaders.PurchasingManagement);
const JobManagement = lazy(pageLoaders.JobManagement);

function preloadAllPages() {
  Object.values(pageLoaders).forEach((load) => void load());
}

function PageFallback() {
  return (
    <main className="flex min-w-0 flex-1 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent-primary border-t-transparent" />
    </main>
  );
}

/** Login gate: nothing of the app renders (or fetches) until the server
 * has accepted a username + password, and — for a new or reset account
 * — the temporary password has been replaced. */
function AppGate() {
  const { status, user } = useAuth();
  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-parang-bg">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent-primary border-t-transparent" />
      </div>
    );
  }
  if (status !== "authenticated" || !user) return <LoginScreen />;
  if (user.mustChangePassword) return <ForcedPasswordChange />;
  // Keyed by account: a different person logging in on this device
  // starts from a clean slate, never the previous person's screens.
  return <AppContent key={user.accountId} />;
}

function AppContent() {
  // The URL decides which page opens, so a refresh or a shared/bookmarked
  // link lands where it points instead of always on Dashboard.
  const [activeTab, setActiveTab] = useState<DatabaseTab>(() =>
    tabFromPath(window.location.pathname)
  );
  const [visitedTabs, setVisitedTabs] = useState<DatabaseTab[]>(() => [activeTab]);
  const scrollByTab = useRef(new Map<DatabaseTab, number>());
  const { user } = useAuth();

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(preloadAllPages);
  }, []);

  // A page this role can't open (typed URL, old bookmark, or the default
  // Dashboard for OPS staff) is swapped for the role's home page. The
  // server would answer 403 anyway; this just avoids an empty screen.
  useEffect(() => {
    if (canOpenTab(user, activeTab)) return;
    const home = homeTabFor(user);
    window.history.replaceState(null, "", pathForTab(home));
    setVisitedTabs((prev) => {
      const allowed = prev.filter((t) => canOpenTab(user, t));
      return allowed.includes(home) ? allowed : [...allowed, home];
    });
    setActiveTab(home);
  }, [user, activeTab]);

  // The window is the scroll container every page shares, so each kept
  // page's scroll position is saved on leave and put back on return.
  useLayoutEffect(() => {
    window.scrollTo(0, scrollByTab.current.get(activeTab) ?? 0);
  }, [activeTab]);

  const showTab = useCallback(
    (requested: DatabaseTab) => {
      const tab = canOpenTab(user, requested) ? requested : homeTabFor(user);
      scrollByTab.current.set(activeTab, window.scrollY);
      setVisitedTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
      setActiveTab(tab);
    },
    [activeTab, user]
  );

  /** In-app navigation (sidebar, page links): one browser history entry
   * per page change, so Back/Forward step through pages. */
  const navigate = useCallback(
    (tab: DatabaseTab) => {
      if (tab !== activeTab) window.history.pushState(null, "", pathForTab(tab));
      showTab(tab);
    },
    [activeTab, showTab]
  );

  // Back/Forward only changes the URL — follow it to that page.
  useEffect(() => {
    const onPopState = () => showTab(tabFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [showTab]);

  // An unknown or non-canonical URL (e.g. "/typo", "/dashboard") was
  // opened as Dashboard — make the address bar say so.
  useEffect(() => {
    // Scroll is restored per page by the layout effect above; the
    // browser's own restoration on Back/Forward would fight it.
    window.history.scrollRestoration = "manual";
    const canonical = pathForTab(tabFromPath(window.location.pathname));
    if (window.location.pathname !== canonical) {
      window.history.replaceState(null, "", canonical + window.location.search + window.location.hash);
    }
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-parang-bg md:flex-row">
      <NetworkActivityBar />
      <Sidebar activePage={activeTab} onNavigate={navigate} />
      {/* Every page visited stays mounted — only hidden — so returning to
          it shows its data, filters and pagination instantly instead of
          refetching from scratch. Pages refresh themselves quietly on
          return when needed (see useRefreshOnShow). */}
      {visitedTabs.filter((tab) => canOpenTab(user, tab)).map((tab) => (
        <div key={tab} className={tab === activeTab ? "contents" : "hidden"}>
          <PageActivityProvider value={tab === activeTab}>
            <Suspense fallback={<PageFallback />}>{renderPage(tab, navigate)}</Suspense>
          </PageActivityProvider>
        </div>
      ))}
    </div>
  );
}

function renderPage(tab: DatabaseTab, onNavigateTab: (tab: DatabaseTab) => void) {
  switch (tab) {
    case "belanja":
      return <PurchasingPortal />;
    case "terima-barang":
      return <ReceivingPortal />;
    case "kerja-repack":
      return <JobPortal type="REPACK" />;
    case "kerja-prep":
      return <JobPortal type="PREP" />;
    case "cek-harian":
      return <SupervisorPortal />;
    case "kelola-pembelian":
      return <PurchasingManagement />;
    case "kelola-prep":
      return <JobManagement key="PREP" type="PREP" />;
    case "kelola-repack":
      return <JobManagement key="REPACK" type="REPACK" />;
    case "category-list":
      return <CategoryListPage onNavigateTab={onNavigateTab} />;
    case "products":
      return <ProductsPage onNavigateTab={onNavigateTab} />;
    case "suppliers":
      return <SuppliersPage onNavigateTab={onNavigateTab} />;
    case "preparation-log":
      return <PreparationLogPage onNavigateTab={onNavigateTab} />;
    case "stock-list":
      return <RawIngredientsPage initialTab="stock-list" onNavigateTab={onNavigateTab} />;
    case "repacked-items":
      return <RepackedItemsPage onNavigateTab={onNavigateTab} />;
    case "prep-items":
      return <PrepItemsPage onNavigateTab={onNavigateTab} />;
    case "stock-purchase":
      return <RawIngredientsPage initialTab="stock-purchase" onNavigateTab={onNavigateTab} />;
    case "repacked-stock":
      return <RawIngredientsPage initialTab="repacked-stock" onNavigateTab={onNavigateTab} />;
    case "staff":
      return <TeamAttendancePage initialTab="roster" onNavigateTab={onNavigateTab} />;
    case "attendance":
      return <TeamAttendancePage initialTab="history" onNavigateTab={onNavigateTab} />;
    case "clean-up-log":
      return <CleanUpLogPage onNavigateTab={onNavigateTab} />;
    case "activity-log":
      return <ActivityLogPage onNavigateTab={onNavigateTab} />;
    case "sales-log":
      return <SalesLogPage onNavigateTab={onNavigateTab} />;
    case "ekstra-tracking":
      return <EkstraTrackingPage onNavigateTab={onNavigateTab} />;
    case "usage-log":
      return <UsageLogPage onNavigateTab={onNavigateTab} />;
    case "waste-log":
      return <WasteLogPage onNavigateTab={onNavigateTab} />;
    case "ingredient-report":
      return <IngredientMovementReportPage onNavigateTab={onNavigateTab} />;
    case "stock-opname":
      return <StockOpnamePage />;
    case "owner-dashboard":
      return <OwnerDashboardPage onNavigateTab={onNavigateTab} />;
    case "users":
      return <UsersPage onNavigateTab={onNavigateTab} />;
    case "dashboard":
    default:
      return <DashboardPage onNavigateTab={onNavigateTab} />;
  }
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  );
}
