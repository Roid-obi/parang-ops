import { Router } from "express";
import {
  getExtraSalesImports,
  getExtraSalesImportById,
  createExtraSalesImport,
  deleteExtraSalesImport,
  mapExtraOption,
  unmapExtraOption,
} from "../controllers/extraSalesController";

const router = Router();

// Registered before "/:id" so Express doesn't read "map" as an id.
router.post("/map", mapExtraOption);
router.delete("/map", unmapExtraOption);
router.get("/", getExtraSalesImports);
router.post("/", createExtraSalesImport);
router.get("/:id", getExtraSalesImportById);
router.delete("/:id", deleteExtraSalesImport);

export default router;
