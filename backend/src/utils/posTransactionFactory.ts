import prisma from "../prismaClient";
import { applyTransactionEffect } from "./transactionStock";
import { buildOrderId, startOfToday } from "./orderId";
import { PaymentMethod, TransactionSource } from "@prisma/client";

interface PosOrderParams {
  menuId: string;
  menuName: string;
  quantity: number;
  paymentMethod: PaymentMethod;
  revenueAmount: number;
  source: Extract<TransactionSource, "POS_WEBHOOK" | "POS_MANUAL_SYNC">;
  externalInvoiceId: string;
}

/**
 * Materializes a POS order (live webhook or recovered via manual
 * sync) into a real Transaction — same recipe deduction and live-cost
 * calculation as a manual transaction (via applyTransactionEffect),
 * always category = SALE since a POS order is always a completed
 * sale. Kept separate from transactionController's createTransaction
 * so the manual-entry path (with its category/price/validation rules)
 * isn't touched by this.
 */
export async function createSaleTransactionFromPos(params: PosOrderParams) {
  const todaysCount = await prisma.transaction.count({
    where: { createdAt: { gte: startOfToday() } },
  });
  const orderId = buildOrderId(todaysCount + 1);

  return prisma.$transaction(async (tx) => {
    const { stockLowFlag, totalCogs, breakdown } = await applyTransactionEffect(
      tx,
      params.menuId,
      params.quantity
    );

    return tx.transaction.create({
      data: {
        orderId,
        source: params.source,
        category: "SALE",
        menuId: params.menuId,
        menuName: params.menuName,
        quantity: params.quantity,
        revenueAmount: params.revenueAmount,
        cogsAmount: totalCogs,
        paymentMethod: params.paymentMethod,
        stockLowFlag,
        externalInvoiceId: params.externalInvoiceId,
        ingredients: {
          create: breakdown.map((row) => ({
            sourceType: row.sourceType,
            packedStockId: row.packedStockId,
            preparedIngredientId: row.preparedIngredientId,
            costGroup: row.costGroup,
            quantity: row.quantity,
            costAtUse: row.costAtUse,
          })),
        },
      },
    });
  });
}
