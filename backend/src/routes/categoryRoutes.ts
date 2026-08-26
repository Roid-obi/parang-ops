import { Router } from "express";
import {
  getInventoryCategories,
  getInventoryCategoryById,
  getInventoryCategoryTypes,
  createInventoryCategory,
  updateInventoryCategory,
  deleteInventoryCategory,
  getProductCategories,
  getProductCategoryById,
  createProductCategory,
  updateProductCategory,
  deleteProductCategory,
  resetCategoryListData,
} from "../controllers/categoryController";

// Two routers, one per Category List tab — mounted separately in
// app.ts (/api/inventory-categories, /api/product-categories) rather
// than one shared "/api/categories/:kind" resource, matching this
// app's existing convention of one distinct top-level resource per
// domain (see ingredientRoutes.ts vs packedStockRoutes.ts, which are
// two closely-related but separately-mounted resources too).

export const inventoryCategoryRoutes = Router();
// Registered before "/:id" — same Express param-matching caveat as
// ingredientRoutes.ts's /taxonomy. "/reset" resets BOTH Inventory and
// Product Categories (see resetCategoryListData's own comment) — it
// lives on this router simply because Category List's Reset button is
// always visible regardless of which tab is open.
inventoryCategoryRoutes.post("/reset", resetCategoryListData);
inventoryCategoryRoutes.get("/types", getInventoryCategoryTypes);
inventoryCategoryRoutes.get("/", getInventoryCategories);
inventoryCategoryRoutes.get("/:id", getInventoryCategoryById);
inventoryCategoryRoutes.post("/", createInventoryCategory);
inventoryCategoryRoutes.put("/:id", updateInventoryCategory);
inventoryCategoryRoutes.delete("/:id", deleteInventoryCategory);

export const productCategoryRoutes = Router();
productCategoryRoutes.get("/", getProductCategories);
productCategoryRoutes.get("/:id", getProductCategoryById);
productCategoryRoutes.post("/", createProductCategory);
productCategoryRoutes.put("/:id", updateProductCategory);
productCategoryRoutes.delete("/:id", deleteProductCategory);
