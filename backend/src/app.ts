import express from "express";
import cors from "cors";
import compression from "compression";
import ingredientRoutes from "./routes/ingredientRoutes";
import preparedIngredientRoutes from "./routes/preparedIngredientRoutes";
import menuRoutes from "./routes/menuRoutes";
import prepLogRoutes from "./routes/prepLogRoutes";
import prepBatchRoutes from "./routes/prepBatchRoutes";
import transactionRoutes from "./routes/transactionRoutes";
import analyticsRoutes from "./routes/analyticsRoutes";
import staffRoutes from "./routes/staffRoutes";
import attendanceRoutes from "./routes/attendanceRoutes";
import purchaseRoutes from "./routes/purchaseRoutes";
import packedStockRoutes from "./routes/packedStockRoutes";
import cleanUpLogRoutes from "./routes/cleanUpLogRoutes";
import dashboardRoutes from "./routes/dashboardRoutes";
import authRoutes from "./routes/authRoutes";
import salesImportRoutes from "./routes/salesImportRoutes";
import extraSalesRoutes from "./routes/extraSalesRoutes";
import { inventoryCategoryRoutes, productCategoryRoutes } from "./routes/categoryRoutes";
import supplierRoutes from "./routes/supplierRoutes";
import inventoryAdjustmentsRoutes from "./routes/inventoryAdjustments";
import repackedItemRoutes from "./routes/repackedItemRoutes";
import { prepCategoryRoutes, prepItemRoutes } from "./routes/prepRoutes";
import ingredientMovementRoutes from "./routes/ingredientMovementRoutes";
import activityLogRoutes from "./routes/activityLogRoutes";
import accountRoutes from "./routes/accountRoutes";
import stockOpnameRoutes from "./routes/stockOpnameRoutes";
import portalRoutes from "./routes/portalRoutes";
import { getOwnerDashboard } from "./controllers/ownerDashboardController";
import { snapshotBeforeChanges } from "./middleware/dailySnapshot";
import { requireAuth, requirePasswordChanged, requireRole, restrictWrites } from "./middleware/auth";
import { closedStockInput } from "./middleware/closedStockInput";
import { limitTaskAccounts } from "./middleware/tasks";
import { requireIntegrationKey } from "./middleware/integrationKey";
import { getMonthlySummaryForKeuangan } from "./controllers/integrationController";

const app = express();

app.disable("x-powered-by");
// Behind Vercel's proxy: lets X-Forwarded-For reflect the real client.
app.set("trust proxy", true);

/**
 * CORS: only the app's own frontend may call this API from a browser.
 * Set CORS_ORIGINS to a comma-separated list, e.g.
 *   CORS_ORIGINS=https://parang-ops-test.vercel.app,http://localhost:5173
 * Left unset, every origin is allowed (local development) and a warning
 * is logged — production must set it.
 */
const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);
if (allowedOrigins.length === 0) {
  console.warn("[security] CORS_ORIGINS is not set — allowing every origin. Set it in production.");
}
app.use(
  cors({
    origin: allowedOrigins.length === 0 ? true : allowedOrigins,
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);
// List endpoints return large JSON (staff photos are inline data URLs),
// which gzips several-fold. The POS event stream is skipped: compression
// buffers output, which would hold SSE events back.
app.use(
  compression({
    filter: (req, res) =>
      !String(res.getHeader("Content-Type") ?? "").includes("text/event-stream") &&
      compression.filter(req, res),
  })
);
app.use(express.json({ limit: "10mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "parang-ops-backend" });
});

// Kopi Parang Keuangan, server to server: a shared key instead of a login.
app.get("/api/integration/monthly-summary", requireIntegrationKey, getMonthlySummaryForKeuangan);

// Apart from the key-protected integration above, login is the only
// public endpoint. Everything mounted after the
// requireAuth line answers 401 without a valid session, and 403 while a
// temporary password still has to be changed.
app.use("/api/auth", authRoutes);
app.use("/api", requireAuth, requirePasswordChanged);
app.use("/api", limitTaskAccounts);
app.use("/api", snapshotBeforeChanges);
app.use("/api/portal", portalRoutes);

// Money figures and account management are role-restricted (403 otherwise).
const ownerOrAdmin = requireRole("OWNER", "ADMIN");
app.use("/api/accounts", requireRole("OWNER"), accountRoutes);
app.use("/api/dashboard", ownerOrAdmin, dashboardRoutes);
app.get("/api/owner-dashboard", requireRole("OWNER"), getOwnerDashboard);
app.use("/api/analytics", ownerOrAdmin, analyticsRoutes);
app.use("/api/reports/ingredient-movement", ownerOrAdmin, ingredientMovementRoutes);

// Master data, prices, recipes and sales imports: OPS may look, not change.
const managed = restrictWrites("OWNER", "ADMIN");
app.use("/api/ingredients", managed, ingredientRoutes);
app.use("/api/prepared-ingredients", managed, preparedIngredientRoutes);
app.use("/api/menus", managed, menuRoutes);
app.use("/api/prep-logs", closedStockInput, prepLogRoutes);
app.use("/api/prep-batches", prepBatchRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/purchases", closedStockInput, purchaseRoutes);
app.use("/api/packed-stocks", closedStockInput, packedStockRoutes);
app.use("/api/cleanup-tasks", cleanUpLogRoutes);
app.use("/api/sales-imports", managed, salesImportRoutes);
app.use("/api/extra-sales", managed, extraSalesRoutes);
app.use("/api/inventory-categories", managed, inventoryCategoryRoutes);
app.use("/api/product-categories", managed, productCategoryRoutes);
app.use("/api/inventory-adjustments", inventoryAdjustmentsRoutes);
app.use("/api/stock-opnames", stockOpnameRoutes);
app.use("/api/suppliers", managed, supplierRoutes);
app.use("/api/repacked-items", managed, repackedItemRoutes);
app.use("/api/prep-categories", managed, prepCategoryRoutes);
app.use("/api/prep-items", managed, prepItemRoutes);
app.use("/api/activity-log", activityLogRoutes);

// Fallback 404
app.use((_req, res) => {
  res.status(404).json({ message: "Route not found" });
});

export default app;
