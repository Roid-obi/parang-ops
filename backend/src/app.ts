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
import { actorMiddleware } from "./middleware/actor";

const app = express();

app.use(cors());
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
app.use(actorMiddleware);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "parang-ops-backend" });
});

app.use("/api/ingredients", ingredientRoutes);
app.use("/api/prepared-ingredients", preparedIngredientRoutes);
app.use("/api/menus", menuRoutes);
app.use("/api/prep-logs", prepLogRoutes);
app.use("/api/prep-batches", prepBatchRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/packed-stocks", packedStockRoutes);
app.use("/api/cleanup-tasks", cleanUpLogRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/sales-imports", salesImportRoutes);
app.use("/api/extra-sales", extraSalesRoutes);
app.use("/api/inventory-categories", inventoryCategoryRoutes);
app.use("/api/product-categories", productCategoryRoutes);
app.use("/api/inventory-adjustments", inventoryAdjustmentsRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/repacked-items", repackedItemRoutes);
app.use("/api/prep-categories", prepCategoryRoutes);
app.use("/api/prep-items", prepItemRoutes);
app.use("/api/reports/ingredient-movement", ingredientMovementRoutes);
app.use("/api/activity-log", activityLogRoutes);

// Fallback 404
app.use((_req, res) => {
  res.status(404).json({ message: "Route not found" });
});

export default app;
