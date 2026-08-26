import { Router } from "express";
import { getStaff, getStaffById, createStaff } from "../controllers/staffController";

const router = Router();

router.get("/", getStaff);
router.get("/:id", getStaffById);
router.post("/", createStaff);

export default router;
