import { Request, Response } from "express";
import prisma from "../prismaClient";
import { createSaleTransactionFromPos } from "../utils/posTransactionFactory";
import { addSseClient, removeSseClient, broadcast } from "../utils/sseHub";
import { PaymentMethod } from "@prisma/client";

const PAYMENT_METHODS: PaymentMethod[] = ["QRIS", "CASH", "EDC", "TRANSFER"];

function randomPaymentMethod(): PaymentMethod {
  return PAYMENT_METHODS[Math.floor(Math.random() * PAYMENT_METHODS.length)];
}

function buildInvoiceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `INV/MJO/${y}${m}${d}/${rand}`;
}

/**
 * POST /api/pos/simulate-order
 * Body: { forceDelay?: boolean }
 *
 * Stands in for a real transaction completing on the Majoo POS
 * tablet. Picks a random menu item and records it as a MockPosOrder
 * (the "external system's" own record) — then simulates whether the
 * webhook carrying that order actually reached us live:
 *  - delivered  → processed immediately into a real Transaction
 *    (source = POS_WEBHOOK), mirroring "Syncing Live"
 *  - not delivered → left sitting in MockPosOrder only, mirroring a
 *    dropped/delayed webhook — recoverable later via Manual Sync
 *
 * ~75% of orders deliver live by default; `forceDelay: true` lets the
 * frontend deterministically create a "missed webhook" scenario for
 * testing the Manual Sync / dedup flow, rather than waiting on chance.
 */
export async function simulateIncomingOrder(req: Request, res: Response) {
  try {
    const forceDelay = Boolean(req.body?.forceDelay);

    const menus = await prisma.menu.findMany();
    if (menus.length === 0) {
      return res.status(400).json({
        message: "No menus exist yet — create one in Recipe Management first.",
      });
    }

    const menu = menus[Math.floor(Math.random() * menus.length)];
    const quantity = 1 + Math.floor(Math.random() * 3);
    const paymentMethod = randomPaymentMethod();
    const invoiceNumber = buildInvoiceNumber();
    const revenueAmount = menu.sellingPrice * quantity;
    const delivered = forceDelay ? false : Math.random() < 0.75;

    const mockOrder = await prisma.mockPosOrder.create({
      data: {
        invoiceNumber,
        menuId: menu.id,
        menuName: menu.menuName,
        quantity,
        paymentMethod,
        revenueAmount,
        deliveredViaWebhook: delivered,
      },
    });

    let transaction = null;
    if (delivered) {
      transaction = await createSaleTransactionFromPos({
        menuId: menu.id,
        menuName: menu.menuName,
        quantity,
        paymentMethod,
        revenueAmount,
        source: "POS_WEBHOOK",
        externalInvoiceId: invoiceNumber,
      });
      broadcast("pos-update", { reason: "webhook", invoiceNumber });
    }

    res.status(201).json({ mockOrder, delivered, transaction });
  } catch (error) {
    console.error("simulateIncomingOrder error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to simulate order",
    });
  }
}

/**
 * POST /api/pos/manual-sync
 *
 * Stands in for actively querying the Majoo REST API for the day's
 * full transaction history. Walks every MockPosOrder recorded today
 * (regardless of whether its webhook succeeded — a real REST query
 * would return the whole day, not just what we missed) and checks
 * for a Transaction with a matching externalInvoiceId. Matches
 * already synced live are safely skipped; anything missing is
 * injected now, deducting stock and correcting the dashboard's
 * financial metrics immediately.
 */
export async function manualSync(_req: Request, res: Response) {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const todaysOrders = await prisma.mockPosOrder.findMany({
      where: { createdAt: { gte: startOfToday } },
      orderBy: { createdAt: "asc" },
    });

    let alreadySynced = 0;
    let newlyInjected = 0;

    for (const order of todaysOrders) {
      const existing = await prisma.transaction.findUnique({
        where: { externalInvoiceId: order.invoiceNumber },
      });
      if (existing) {
        alreadySynced++;
        continue;
      }

      await createSaleTransactionFromPos({
        menuId: order.menuId,
        menuName: order.menuName,
        quantity: order.quantity,
        paymentMethod: order.paymentMethod,
        revenueAmount: order.revenueAmount,
        source: "POS_MANUAL_SYNC",
        externalInvoiceId: order.invoiceNumber,
      });
      newlyInjected++;
    }

    if (newlyInjected > 0) {
      broadcast("pos-update", { reason: "manual-sync", newlyInjected });
    }

    res.json({ checked: todaysOrders.length, alreadySynced, newlyInjected });
  } catch (error) {
    console.error("manualSync error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to run manual sync",
    });
  }
}

/**
 * GET /api/pos/mock-orders?limit=
 * Lists recent simulated POS orders with a derived status, purely for
 * visibility while testing the live/dedup/manual-sync flow:
 *  - LIVE      → delivered via webhook in real time
 *  - PENDING   → simulated as delayed/dropped, not yet recovered
 *  - RECOVERED → was missing, then injected by Manual Sync
 */
export async function getMockOrders(req: Request, res: Response) {
  try {
    const limit = parseInt((req.query.limit as string) ?? "10", 10);
    const orders = await prisma.mockPosOrder.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const invoiceNumbers = orders.map((o) => o.invoiceNumber);
    const transactions = await prisma.transaction.findMany({
      where: { externalInvoiceId: { in: invoiceNumbers } },
      select: { externalInvoiceId: true, source: true },
    });
    const sourceByInvoice = new Map(
      transactions.map((t) => [t.externalInvoiceId, t.source])
    );

    const items = orders.map((o) => {
      const matchedSource = sourceByInvoice.get(o.invoiceNumber);
      const status =
        matchedSource === "POS_MANUAL_SYNC"
          ? "RECOVERED"
          : matchedSource === "POS_WEBHOOK"
          ? "LIVE"
          : "PENDING";
      return { ...o, status };
    });

    res.json({ items });
  } catch (error) {
    console.error("getMockOrders error:", error);
    res.status(500).json({ message: "Failed to fetch mock POS orders" });
  }
}

/**
 * GET /api/pos/stream
 * Server-Sent Events endpoint — the frontend subscribes so Recent
 * Sales Logs and the dashboard update live when a simulated webhook
 * fires or a Manual Sync injects new orders, no polling or page
 * refresh required.
 */
export function streamEvents(req: Request, res: Response) {
  req.socket.setTimeout(0);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(": connected\n\n");

  const client = { res };
  addSseClient(client);

  req.on("close", () => {
    removeSseClient(client);
  });
}
