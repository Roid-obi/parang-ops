import { Router } from "express";
import {
  getCleanUpTasks,
  createCleanUpTask,
  updateCleanUpTask,
  deleteCleanUpTask,
  completeCleanUpTask,
  uncompleteCleanUpTask,
  reorderCleanUpTasks,
  getCleanUpHistory,
} from "../controllers/cleanUpLogController";

const router = Router();

// NOTE: /history and /reorder must be registered before /:id, or
// Express would match them as an :id param instead.
router.get("/history", getCleanUpHistory);
router.put("/reorder", reorderCleanUpTasks);

router.get("/", getCleanUpTasks);
router.post("/", createCleanUpTask);
router.put("/:id", updateCleanUpTask);
router.delete("/:id", deleteCleanUpTask);
router.post("/:id/complete", completeCleanUpTask);
router.delete("/:id/complete", uncompleteCleanUpTask);

export default router;
