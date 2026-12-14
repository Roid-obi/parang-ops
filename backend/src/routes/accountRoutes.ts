import { Router } from "express";
import {
  listAccounts,
  createAccount,
  updateAccount,
  resetAccountPassword,
  revokeAccountSessions,
  listAuthEvents,
} from "../controllers/accountController";

// Mounted behind requireRole("OWNER") in app.ts.
const router = Router();

router.get("/", listAccounts);
router.get("/auth-events", listAuthEvents);
router.post("/", createAccount);
router.put("/:id", updateAccount);
router.post("/:id/reset-password", resetAccountPassword);
router.post("/:id/revoke-sessions", revokeAccountSessions);

export default router;
