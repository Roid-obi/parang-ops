import { Router } from "express";
import {
  getPrepLogs,
  getPrepLogById,
  createPrepLog,
  deletePrepLog,
} from "../controllers/prepLogController";

const router = Router();

router.get("/", getPrepLogs);
router.get("/:id", getPrepLogById);
router.post("/", createPrepLog);
// No PUT — every field on a batch is derived from its recipe now, so
// there's nothing left to edit; delete and re-log instead.
router.delete("/:id", deletePrepLog);

export default router;
