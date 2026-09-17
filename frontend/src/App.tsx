import { useState } from "react";
import Sidebar from "./components/Sidebar";
import SalesLogPage from "./pages/SalesLog";
import CategoryListPage from "./pages/CategoryList";
import RawIngredientsPage from "./pages/RawIngredients";
import RepackedItemsPage from "./pages/RepackedItems";
import PrepItemsPage from "./pages/PrepItems";
import ProductsPage from "./pages/Products";
import SuppliersPage from "./pages/Suppliers";
import PreparationLogPage from "./pages/PreparationLog";
import TeamAttendancePage from "./pages/TeamAttendance";
import CleanUpLogPage from "./pages/CleanUpLog";
import ActivityLogPage from "./pages/ActivityLog";
import DashboardPage from "./pages/Dashboard";
import UsageLogPage from "./pages/UsageLog";
import WasteLogPage from "./pages/WasteLog";
import IngredientMovementReportPage from "./pages/IngredientMovementReport";
import PinGate from "./components/PinGate";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { DatabaseTab } from "./types/navigation";

function AppContent() {
  const [activeTab, setActiveTab] = useState<DatabaseTab>("dashboard");
  const { staff, unlock } = useAuth();

  if (!staff) {
    return <PinGate onUnlock={unlock} />;
  }

  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar activePage={activeTab} onNavigate={setActiveTab} />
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
