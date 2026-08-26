import { Router } from "express";
import {
  getInventoryItems,
  getInventoryItemsForDropdown,
  getInventoryItemById,
  createInventoryItem,
} from "../controllers/inventoryItemController";

const router = Router();
router.get("/dropdown", getInventoryItemsForDropdown); // must come before /:id
router.get("/", getInventoryItems);
router.get("/:id", getInventoryItemById);
router.post("/", createInventoryItem);

export default router;
