import { Router } from "express";
import {
  getPreparedIngredients,
  getPreparedIngredientById,
  getPreparedUsageHistory,
  createPreparedIngredient,
  updatePreparedIngredient,
  deletePreparedIngredient,
} from "../controllers/preparedIngredientController";

const router = Router();

router.get("/", getPreparedIngredients);
router.get("/:id/usage-history", getPreparedUsageHistory);
router.get("/:id", getPreparedIngredientById);
router.post("/", createPreparedIngredient);
router.put("/:id", updatePreparedIngredient);
router.delete("/:id", deletePreparedIngredient);

export default router;
