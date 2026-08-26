import { Router } from "express";
import {
  getAttendanceLogs,
  checkIn,
  checkOut,
  getTodayStatus,
} from "../controllers/attendanceController";

const router = Router();

// No PUT/DELETE on /logs: an "immutable registry" per the spec.
router.get("/logs", getAttendanceLogs);
router.get("/today-status", getTodayStatus);
router.post("/check-in", checkIn);
router.post("/check-out", checkOut);

export default router;
