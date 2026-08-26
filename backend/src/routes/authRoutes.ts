import { Router } from "express";
import { verifyPin, getAuthStatus } from "../controllers/authController";

const router = Router();

router.get("/status", getAuthStatus);
router.post("/verify-pin", verifyPin);

export default router;
