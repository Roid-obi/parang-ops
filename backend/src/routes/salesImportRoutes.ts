import { Router } from "express";
import {
  getSalesImports,
  getSalesImportById,
  createSalesImport,
  deleteSalesImport,
  mapNameToProduct,
  postPendingSales,
} from "../controllers/salesImportController";

const router = Router();

// Registered before "/:id" so Express doesn't read "map-name" as an id.
router.post("/map-name", mapNameToProduct);
router.post("/post-pending", postPendingSales);
router.get("/", getSalesImports);
router.post("/", createSalesImport);
router.get("/:id", getSalesImportById);
router.delete("/:id", deleteSalesImport);

export default router;
