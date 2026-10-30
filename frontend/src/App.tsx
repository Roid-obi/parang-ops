import { lazy, Suspense, useEffect, useState } from "react";
import Sidebar from "./components/Sidebar";
import PinGate from "./components/PinGate";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { DatabaseTab } from "./types/navigation";

/* Each page is its own chunk, so the first load only downloads the
 * page you land on. The rest are fetched in the background once the
 * app is unlocked (see preloadAllPages), so switching tabs never waits
 * on a download. */
const pageLoaders = {
  SalesLogPage: () => import("./pages/SalesLog"),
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
  const [activeTab, setActiveTab] = useState<DatabaseTab>("dashboard");
  const { staff, unlock } = useAuth();

  useEffect(() => {
    if (!staff) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(preloadAllPages);
  }, [staff]);

  if (!staff) {
    return <PinGate onUnlock={unlock} />;
  }

  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar activePage={activeTab} onNavigate={setActiveTab} />
      <Suspense fallback={<PageFallback />}>
      {(() => {
        switch (activeTab) {
          case "category-list":
            return <CategoryListPage onNavigateTab={setActiveTab} />;
          case "products":
            return <ProductsPage onNavigateTab={setActiveTab} />;
          case "suppliers":
            return <SuppliersPage onNavigateTab={setActiveTab} />;
          case "preparation-log":
            return <PreparationLogPage onNavigateTab={setActiveTab} />;
          case "stock-list":
            return <RawIngredientsPage initialTab="stock-list" onNavigateTab={setActiveTab} />;
          case "repacked-items":
            return <RepackedItemsPage onNavigateTab={setActiveTab} />;
          case "prep-items":
            return <PrepItemsPage onNavigateTab={setActiveTab} />;
          case "stock-purchase":
            return <RawIngredientsPage initialTab="stock-purchase" onNavigateTab={setActiveTab} />;
          case "repacked-stock":
            return <RawIngredientsPage initialTab="repacked-stock" onNavigateTab={setActiveTab} />;
          case "staff":
            return <TeamAttendancePage initialTab="roster" onNavigateTab={setActiveTab} />;
          case "attendance":
            return <TeamAttendancePage initialTab="history" onNavigateTab={setActiveTab} />;
          case "clean-up-log":
            return <CleanUpLogPage onNavigateTab={setActiveTab} />;
          case "activity-log":
            return <ActivityLogPage onNavigateTab={setActiveTab} />;
          case "sales-log":
            return <SalesLogPage onNavigateTab={setActiveTab} />;
          case "usage-log":
            return <UsageLogPage onNavigateTab={setActiveTab} />;
          case "waste-log":
            return <WasteLogPage onNavigateTab={setActiveTab} />;
          case "ingredient-report":
            return <IngredientMovementReportPage onNavigateTab={setActiveTab} />;
          case "dashboard":
          default:
            return <DashboardPage onNavigateTab={setActiveTab} />;
        }
      })()}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
