import { Router } from "express";
import { login, logout, me, changePassword } from "../controllers/authController";
import { requireAuth } from "../middleware/auth";

const router = Router();

// The only public route in the API.
router.post("/login", login);

// Logged in, but allowed even while a temporary password must still be
// changed — that's how the user gets past it.
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);
router.post("/change-password", requireAuth, changePassword);

export default router;
