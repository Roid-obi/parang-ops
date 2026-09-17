import { Router } from "express";
import { getActivityLog, getActivityLogEntityTypes } from "../controllers/activityLogController";

const router = Router();

// Must be registered before /:id-shaped routes if any are ever added.
router.get("/entity-types", getActivityLogEntityTypes);
router.get("/", getActivityLog);

export default router;
