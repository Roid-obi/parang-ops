import { Router } from "express";
import {
  getRepackedItems,
  getRepackedItemFilterOptions,
  getRepackedItemById,
  createRepackedItem,
  updateRepackedItem,
  deleteRepackedItem,
  resetRepackedItems,
} from "../controllers/repackedItemController";

const router = Router();

// Registered before "/:id" — same Express param-matching caveat as
// every other "/reset"/"/filter-options"-style sub-route in this app.
router.post("/reset", resetRepackedItems);
router.get("/filter-options", getRepackedItemFilterOptions);
router.get("/", getRepackedItems);
router.get("/:id", getRepackedItemById);
router.post("/", createRepackedItem);
router.put("/:id", updateRepackedItem);
router.delete("/:id", deleteRepackedItem);

export default router;
