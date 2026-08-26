import { Router } from "express";
import {
  getSuppliers,
  getSupplierFilterOptions,
  getSupplierById,
  createSupplier,
  updateSupplier,
  deleteSupplier,
  resetSuppliersData,
} from "../controllers/supplierController";

const router = Router();

// Registered before "/:id" — same Express param-matching caveat as
// every other "/reset"/"/filter-options"-style sub-route in this app.
router.post("/reset", resetSuppliersData);
router.get("/filter-options", getSupplierFilterOptions);
router.get("/", getSuppliers);
router.get("/:id", getSupplierById);
router.post("/", createSupplier);
router.put("/:id", updateSupplier);
router.delete("/:id", deleteSupplier);

export default router;
