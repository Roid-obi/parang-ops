import { Router } from "express";
import {
  getPrepBatches,
  createPrepBatch,
  updatePrepBatch,
  deletePrepBatch,
} from "../controllers/prepBatchController";

const router = Router();

router.get("/", getPrepBatches);
router.post("/", createPrepBatch);
router.put("/:id", updatePrepBatch);
router.delete("/:id", deletePrepBatch);

export default router;
