import { Router } from "express";
import {
  createAdjustment,
  deleteAdjustment,
  getAdjustments,
} from "../controllers/inventoryAdjustmentController";

const router = Router();

router.get("/", getAdjustments);
router.post("/", createAdjustment);
router.delete("/:id", deleteAdjustment);

export default router;
