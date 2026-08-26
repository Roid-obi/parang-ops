import { Router } from "express";
import {
  getPackedStocks,
  getPackedStockById,
  getPackedStockUsageHistory,
  createPackedStock,
  updatePackedStock,
  deletePackedStock,
} from "../controllers/packedStockController";

const router = Router();

router.get("/", getPackedStocks);
router.get("/:id/usage-history", getPackedStockUsageHistory);
router.get("/:id", getPackedStockById);
router.post("/", createPackedStock);
router.put("/:id", updatePackedStock);
router.delete("/:id", deletePackedStock);

export default router;
