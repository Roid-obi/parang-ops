import { Router } from "express";
import {
  getMenus,
  getMenuById,
  createMenu,
  updateMenu,
  deleteMenu,
  resetProductsData,
} from "../controllers/menuController";

const router = Router();

// Before "/:id" — same Express param-matching caveat as every other
// "/reset"-style sub-route in this app.
router.post("/reset", resetProductsData);
router.get("/", getMenus);
router.get("/:id", getMenuById);
router.post("/", createMenu);
router.put("/:id", updateMenu);
router.delete("/:id", deleteMenu);

export default router;
