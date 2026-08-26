import { Router } from "express";
import {
  getPrepCategories,
  getPrepCategoryById,
  createPrepCategory,
  updatePrepCategory,
  deletePrepCategory,
  getPrepItems,
  getPrepItemById,
  getPrepItemFilterOptions,
  createPrepItem,
  updatePrepItem,
  deletePrepItem,
  resetPrepItems,
} from "../controllers/prepController";

// Two routers, same convention as categoryRoutes.ts — one top-level
// resource per domain, mounted separately in app.ts.

export const prepCategoryRoutes = Router();
prepCategoryRoutes.get("/", getPrepCategories);
prepCategoryRoutes.get("/:id", getPrepCategoryById);
prepCategoryRoutes.post("/", createPrepCategory);
prepCategoryRoutes.put("/:id", updatePrepCategory);
prepCategoryRoutes.delete("/:id", deletePrepCategory);

export const prepItemRoutes = Router();
// Registered before "/:id" — same Express param-matching caveat as
// every other "/reset"/"/filter-options" sub-route in this app.
prepItemRoutes.post("/reset", resetPrepItems);
prepItemRoutes.get("/filter-options", getPrepItemFilterOptions);
prepItemRoutes.get("/", getPrepItems);
prepItemRoutes.get("/:id", getPrepItemById);
prepItemRoutes.post("/", createPrepItem);
prepItemRoutes.put("/:id", updatePrepItem);
prepItemRoutes.delete("/:id", deletePrepItem);
