import { Router } from "express";
import {
  getTransactions,
  getTransactionById,
  createTransaction,
} from "../controllers/transactionController";

const router = Router();

// No PUT or DELETE: transactions are a create-only, unalterable audit
// log by design (see the Transaction model's schema comment).
router.get("/", getTransactions);
router.get("/:id", getTransactionById);
router.post("/", createTransaction);

export default router;
