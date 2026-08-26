import { Request, Response } from "express";
import prisma from "../prismaClient";
import { applyPurchase } from "../utils/rawIngredientStock";

interface ExistingItemInput {
  rawIngredientId: string;
  quantity: number;
  pricePerUnit: number;
}

/**
 * POST /api/purchases
 * Body: { supplier, purchasedBy, purchasedAt, items: [{ rawIngredientId, quantity, pricePerUnit }] }
 *
 * "New Purchase" — one or more existing ingredients bought from one
 * supplier on one date. Each line item runs through the same
 * applyPurchase() weighted-average update as the single-item "Record
 * Purchase" flow (and gets its own RawIngredientStockEvent); this
 * endpoint just wraps them under one Purchase header so a multi-item
 * buy is browsable as one event instead of N disconnected ones.
 */
export async function createPurchase(req: Request, res: Response) {
  try {
    const { supplier, purchasedBy, purchasedAt, items } = req.body as {
      supplier: string;
      purchasedBy: string;
      purchasedAt?: string;
      items: ExistingItemInput[];
    };

    if (!supplier || !purchasedBy) {
      return res.status(400).json({ message: "supplier and purchasedBy are required" });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "At least one item is required" });
    }
    for (const item of items) {
      if (!item.rawIngredientId || !item.quantity || item.quantity <= 0) {
        return res.status(400).json({ message: "Each item needs a valid rawIngredientId and quantity > 0" });
      }
      if (item.pricePerUnit === undefined || item.pricePerUnit < 0) {
        return res.status(400).json({ message: "Each item needs a pricePerUnit >= 0" });
      }
    }

    const purchasedAtDate = purchasedAt ? new Date(purchasedAt) : new Date();
    const totalPrice = items.reduce((sum, i) => sum + i.quantity * i.pricePerUnit, 0);

    const purchase = await prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: { supplier, purchasedBy, purchasedAt: purchasedAtDate, totalPrice },
      });

      for (const item of items) {
        await applyPurchase(tx, item.rawIngredientId, {
          quantity: item.quantity,
          totalPrice: item.quantity * item.pricePerUnit,
          purchasedBy,
          purchasedAt: purchasedAtDate,
          supplier,
          note: `Purchase from ${supplier}`,
        });

        await tx.purchaseItem.create({
          data: {
            purchaseId: created.id,
            rawIngredientId: item.rawIngredientId,
            quantity: item.quantity,
            pricePerUnit: item.pricePerUnit,
          },
        });
      }

      return tx.purchase.findUnique({
        where: { id: created.id },
        include: { items: { include: { rawIngredient: true } } },
      });
    });

    res.status(201).json(purchase);
  } catch (error) {
    console.error("createPurchase error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to record purchase",
    });
  }
}
