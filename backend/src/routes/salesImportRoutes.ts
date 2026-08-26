import { Router } from "express";
import {
  getSalesImports,
  getSalesImportById,
  createSalesImport,
  deleteSalesImport,
  mapSkuToProduct,
} from "../controllers/salesImportController";

const router = Router();

// Registered before "/:id" so Express doesn't read "map-sku" as an id.
router.post("/map-sku", mapSkuToProduct);
router.get("/", getSalesImports);
router.post("/", createSalesImport);
router.get("/:id", getSalesImportById);
router.delete("/:id", deleteSalesImport);

export default router;
