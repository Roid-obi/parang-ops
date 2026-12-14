import { Router } from "express";
import {
  getStaff,
  getStaffById,
  createStaff,
  updateStaff,
  deleteStaff,
} from "../controllers/staffController";
import { requireRole } from "../middleware/auth";

const router = Router();

router.get("/", getStaff);
router.get("/:id", getStaffById);
// Adding people is the owner's job. Editing/deleting: the person
// themself or an OWNER — checked inside the controller.
router.post("/", requireRole("OWNER"), createStaff);
router.put("/:id", updateStaff);
router.delete("/:id", deleteStaff);

export default router;
