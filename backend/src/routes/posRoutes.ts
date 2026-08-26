import { Router } from "express";
import {
  simulateIncomingOrder,
  manualSync,
  getMockOrders,
  streamEvents,
} from "../controllers/posController";

const router = Router();

router.get("/stream", streamEvents);
router.get("/mock-orders", getMockOrders);
router.post("/simulate-order", simulateIncomingOrder);
router.post("/manual-sync", manualSync);

export default router;
