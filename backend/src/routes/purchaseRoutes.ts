import { Router } from "express";
import { createPurchase } from "../controllers/purchaseController";

const router = Router();

router.post("/", createPurchase);

export default router;
