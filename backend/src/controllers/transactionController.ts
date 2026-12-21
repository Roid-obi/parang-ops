import { Request, Response } from "express";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
import { applyTransactionEffect, transactionIngredientRows } from "../utils/transactionStock";
import { buildOrderId, startOfToday } from "../utils/orderId";
import { wasteReasonError } from "../utils/wasteReason";

const VALID_CATEGORIES = ["SALE", "CALIBRATION", "INTERNAL", "WASTE"];
// Bank Transfer removed — no longer an accepted payment channel for
// new manual sales (existing historical TRANSFER records, if any,
// are untouched — this only gates new transactions).
const VALID_PAYMENT_METHODS = ["QRIS", "CASH", "EDC"];

function serializeTransaction(t: any) {
  return {
    id: t.id,
    orderId: t.orderId,
    source: t.source,
    category: t.category,
    menuId: t.menuId,
    menuName: t.menuName,
    quantity: t.quantity,
    revenueAmount: t.revenueAmount,
    cogsAmount: t.cogsAmount,
    paymentMethod: t.paymentMethod,
    wasteReason: t.wasteReason,
    notes: t.notes,
    recordedBy: t.recordedBy,
    stockLowFlag: t.stockLowFlag,
    createdAt: t.createdAt,
  };
}

/**
 * GET /api/transactions
 * ?search= matches orderId or menuName (the "Filter Order ID..." box
 * on the Recent Sales Logs table). ?category= filters by transaction
 * category. Paginated via ?page=&limit=, newest first.
 */
export async function getTransactions(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const category = req.query.category as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "10", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        OR: [
          { orderId: { contains: search, mode: "insensitive" as const } },
          { menuName: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (category && VALID_CATEGORIES.includes(category)) {
      andConditions.push({ category });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({
      items: items.map(serializeTransaction),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("getTransactions error:", error);
    res.status(500).json({ message: "Failed to fetch transactions" });
  }
}

/**
 * GET /api/transactions/:id
 */
export async function getTransactionById(req: Request, res: Response) {
  try {
    const transaction = await prisma.transaction.findUnique({
      where: { id: req.params.id },
    });
    if (!transaction) {
      return res.status(404).json({ message: "Transaction not found" });
    }
    res.json(serializeTransaction(transaction));
  } catch (error) {
    console.error("getTransactionById error:", error);
    res.status(500).json({ message: "Failed to fetch transaction" });
  }
}

/**
 * POST /api/transactions
 * Body: { category, menuId, quantity, price?, paymentMethod?, wasteReason?, notes? }
 *
 * - category = SALE: `price` is the actual amount charged (may differ
 *   from menu.sellingPrice * quantity, e.g. a bulk discount) and
 *   `paymentMethod` is required.
 * - category = INTERNAL: `price` is the real retail value of what was
 *   consumed (e.g. a staff/owner's drink) — recorded for an accurate
 *   history, but every revenue/Net Income/AOV/etc. dashboard query
 *   already filters strictly to category = "SALE" (see
 *   analyticsController.ts), so this never inflates real sales
 *   figures. No payment method, since nothing was actually paid.
 * - category = CALIBRATION | WASTE: revenue is always 0 regardless of
 *   what's sent — neither represents something a person actually
 *   received value from (a calibration run or spillage has no
 *   beneficiary), unlike Internal Consumption. WASTE needs a
 *   `wasteReason`.
 * - In every case, cogsAmount is the sum of each recipe ingredient's
 *   live cost (current price × quantity consumed), and the menu's
 *   recipe ingredients are deducted from RawIngredient stock.
 */
export async function createTransaction(req: Request, res: Response) {
  try {
    const { category, menuId, quantity, price, paymentMethod, wasteReason, notes } = req.body;

    if (!category || !VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        message: `category must be one of ${VALID_CATEGORIES.join(", ")}`,
      });
    }
    if (!menuId || !Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({ message: "menuId and a whole, positive quantity are required" });
    }
    if (category === "SALE") {
      if (!paymentMethod || !VALID_PAYMENT_METHODS.includes(paymentMethod)) {
        return res.status(400).json({
          message: `paymentMethod is required for Manual Sales Backup and must be one of ${VALID_PAYMENT_METHODS.join(", ")}`,
        });
      }
    }

    const reasonError = category === "WASTE" ? wasteReasonError(wasteReason, notes) : null;
    if (reasonError) return res.status(400).json({ message: reasonError });

    const menu = await prisma.menu.findUnique({ where: { id: menuId } });
    if (!menu) {
      return res.status(404).json({ message: "Selected product (menu) not found" });
    }

    const qty = Number(quantity);
    const carriesRealPrice = category === "SALE" || category === "INTERNAL";
    const revenueAmount = carriesRealPrice ? Math.round(Number(price) || 0) : 0;

    const transaction = await stockTransaction(async (tx) => {
      const todaysCount = await tx.transaction.count({
        where: { createdAt: { gte: startOfToday() } },
      });
      const orderId = buildOrderId(todaysCount + 1);

      const { stockLowFlag, totalCogs, breakdown } = await applyTransactionEffect(
        tx,
        menuId,
        qty
      );

      return tx.transaction.create({
        data: {
          orderId,
          source: "MANUAL",
          category,
          menuId,
          menuName: menu.menuName,
          quantity: qty,
          revenueAmount,
          cogsAmount: totalCogs,
          paymentMethod: category === "SALE" ? paymentMethod : null,
          wasteReason: category === "WASTE" ? wasteReason : null,
          notes: notes || null,
          recordedBy: req.actorName ?? null,
          stockLowFlag,
          ingredients: { create: transactionIngredientRows(breakdown) },
        },
      });
    });

    res.status(201).json(serializeTransaction(transaction));
  } catch (error) {
    console.error("createTransaction error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create transaction",
    });
  }
}
