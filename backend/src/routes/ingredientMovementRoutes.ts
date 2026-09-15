import { Router } from "express";
import { getMovementSummary, getMovementLedger } from "../controllers/ingredientMovementController";

const router = Router();

router.get("/summary", getMovementSummary);
router.get("/ledger", getMovementLedger);

export default router;
