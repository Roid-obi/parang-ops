import { Request, Response } from "express";
import { AdjustmentCategory, InventoryItemType } from "@prisma/client";
import * as adjustmentService from "../services/inventoryAdjustmentService";
import { wasteReasonError } from "../utils/wasteReason";

export async function createAdjustment(req: Request, res: Response) {
  try {
    const { category, itemType, itemId, quantity, wasteReason, reason } = req.body;
    // The logged-in person, not whatever name the form sends.
    const recordedBy = req.actorName ?? req.body.recordedBy;

    if (!category || !itemType || !itemId || quantity === undefined || quantity === null || quantity === "" || !recordedBy) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const numericQuantity = Number(quantity);
    if (!Number.isFinite(numericQuantity) || numericQuantity <= 0) {
      return res.status(400).json({ error: "Quantity must be a positive number" });
    }

    if (!Object.values(AdjustmentCategory).includes(category)) {
      return res.status(400).json({ error: "Invalid adjustment category" });
    }

    if (!Object.values(InventoryItemType).includes(itemType)) {
      return res.status(400).json({ error: "Invalid item type" });
    }

    const reasonError = category === "WASTE" ? wasteReasonError(wasteReason, reason) : null;
    if (reasonError) return res.status(400).json({ error: reasonError });

    const adjustment = await adjustmentService.createAdjustment({
      category: category as AdjustmentCategory,
      itemType: itemType as InventoryItemType,
      itemId,
      quantity: numericQuantity,
      wasteReason: category === "WASTE" ? wasteReason : null,
      reason,
      recordedBy,
      actorName: req.actorName,
    });

    res.status(201).json(adjustment);
  } catch (err) {
    console.error("Error creating inventory adjustment:", err);
    res.status(500).json({ 
      error: "Failed to create inventory adjustment",
      details: err instanceof Error ? err.message : String(err)
    });
  }
}

export async function deleteAdjustment(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await adjustmentService.deleteAdjustment(id, req.actorName);
    res.json({ success: true });
  } catch (err) {
    if (err instanceof adjustmentService.PortalWasteError) {
      return res.status(409).json({ error: err.message });
    }
    console.error("Error deleting inventory adjustment:", err);
    res.status(500).json({ 
      error: "Failed to delete inventory adjustment",
      details: err instanceof Error ? err.message : String(err)
    });
  }
}

export async function getAdjustments(req: Request, res: Response) {
  try {
    const { category } = req.query;
    
    if (category !== "USAGE" && category !== "WASTE") {
      return res.status(400).json({ error: "Valid category (USAGE or WASTE) is required" });
    }
    
    const adjustments = await adjustmentService.getAdjustments(category as AdjustmentCategory);
    res.json(adjustments);
  } catch (err) {
    console.error("Error fetching inventory adjustments:", err);
    res.status(500).json({ 
      error: "Failed to fetch inventory adjustments",
      details: err instanceof Error ? err.message : String(err)
    });
  }
}
