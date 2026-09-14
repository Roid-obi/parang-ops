import { Router } from "express";
import {
  getIngredients,
  getIngredientById,
  createIngredient,
  updateIngredient,
  deleteIngredient,
  purchaseIngredient,
  adjustIngredient,
  getIngredientUsageHistory,
  getIngredientTaxonomy,
  getStockStatusOverview,
  resetStockData,
  getUnitUsage,
} from "../controllers/ingredientController";
import { importStockList } from "../controllers/stockImportController";

const router = Router();

// NOTE: these must be registered before /:id, or Express would match
// them as an :id param instead (same caveat as prep-logs/categories).
router.get("/taxonomy", getIngredientTaxonomy);
router.get("/stock-status", getStockStatusOverview);
router.get("/unit-usage", getUnitUsage);
router.post("/reset", resetStockData);
router.post("/import", importStockList);

router.get("/", getIngredients);
router.get("/:id", getIngredientById);
router.get("/:id/usage-history", getIngredientUsageHistory);
router.post("/", createIngredient);
router.post("/:id/purchase", purchaseIngredient);
router.post("/:id/adjustment", adjustIngredient);
router.put("/:id", updateIngredient);
router.delete("/:id", deleteIngredient);

export default router;
