import { Router } from "express";
import {
  createPurchase,
  getPurchaseById,
  getPurchases,
  updatePurchaseDetails,
} from "../controllers/purchaseController";
import { requireRole } from "../middleware/auth";

const router = Router();

router.get("/", getPurchases);
router.get("/:id", getPurchaseById);
router.post("/", createPurchase);
router.patch("/:id", requireRole("OWNER", "ADMIN"), updatePurchaseDetails);

export default router;
