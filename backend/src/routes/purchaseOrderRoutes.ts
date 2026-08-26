import { Router } from "express";
import {
  createAndReceivePurchase,
  getPurchaseOrders,
  getPurchaseOrderById,
} from "../controllers/purchaseOrderController";

const router = Router();
router.get("/", getPurchaseOrders);
router.get("/:id", getPurchaseOrderById);
router.post("/", createAndReceivePurchase);

export default router;
