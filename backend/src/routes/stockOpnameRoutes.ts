import { Router } from "express";
import {
  getSheet,
  getStockOpnameById,
  getStockOpnames,
  postStockOpname,
} from "../controllers/stockOpnameController";

const router = Router();

router.get("/", getStockOpnames);
router.get("/sheet", getSheet);
router.get("/:id", getStockOpnameById);
router.post("/", postStockOpname);

export default router;
