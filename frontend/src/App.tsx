import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import PinGate from "./components/PinGate";
import NetworkActivityBar from "./components/NetworkActivityBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { PageActivityProvider } from "./context/PageActivityContext";
import { DatabaseTab } from "./types/navigation";
import { pathForTab, tabFromPath } from "./utils/tabRoutes";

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

function AppContent() {
  // The URL decides which page opens, so a refresh or a shared/bookmarked
  // link lands where it points instead of always on Dashboard.
  const [activeTab, setActiveTab] = useState<DatabaseTab>(() =>
    tabFromPath(window.location.pathname)
  );
  const [visitedTabs, setVisitedTabs] = useState<DatabaseTab[]>(() => [activeTab]);
  const scrollByTab = useRef(new Map<DatabaseTab, number>());
  const { staff, unlock } = useAuth();

  useEffect(() => {
    if (!staff) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(preloadAllPages);
  }, [staff]);

  // Locking unmounts every page (PinGate replaces the whole app), so the
  // next unlock starts from a clean slate rather than the last staff
  // member's half-filled screens.
  useEffect(() => {
    if (!staff) {
      setVisitedTabs([activeTab]);
      scrollByTab.current.clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff]);

  // The window is the scroll container every page shares, so each kept
  // page's scroll position is saved on leave and put back on return.
  useLayoutEffect(() => {
    window.scrollTo(0, scrollByTab.current.get(activeTab) ?? 0);
  }, [activeTab]);

  const showTab = useCallback(
    (tab: DatabaseTab) => {
      scrollByTab.current.set(activeTab, window.scrollY);
      setVisitedTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
      setActiveTab(tab);
    },
    [activeTab]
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

  if (!staff) {
    return <PinGate onUnlock={unlock} />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-parang-bg md:flex-row">
      <NetworkActivityBar />
      <Sidebar activePage={activeTab} onNavigate={navigate} />
      {/* Every page visited stays mounted — only hidden — so returning to
          it shows its data, filters and pagination instantly instead of
          refetching from scratch. Pages refresh themselves quietly on
          return when needed (see useRefreshOnShow). */}
      {visitedTabs.map((tab) => (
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
    case "dashboard":
    default:
      return <DashboardPage onNavigateTab={onNavigateTab} />;
  }
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
