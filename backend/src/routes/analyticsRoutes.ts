import { Router } from "express";
import {
  getSummary,
  getChart,
  getPaymentConversion,
} from "../controllers/analyticsController";

const router = Router();

router.get("/summary", getSummary);
router.get("/chart", getChart);
router.get("/payment-conversion", getPaymentConversion);

export default router;
