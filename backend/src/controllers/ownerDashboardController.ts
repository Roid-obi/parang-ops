import { Request, Response } from "express";
import { getAdminCompliance } from "../services/adminCompliance";
import { getInventoryForMonth } from "../services/inventoryHistory";
import { getIdleStock } from "../services/idleStock";
import { getMaterialUsage } from "../services/materialUsage";
import { getPriceIncreases } from "../services/priceIncreases";
import { getPurchaseTotals } from "../services/purchaseTotals";
import { getRestockList } from "../services/restockList";
import { getLastCompleteOpname } from "../services/stockOpname";
import { getWasteTotals } from "../services/wasteTotals";
import { jakartaDay, jakartaMonthRange, shiftMonth } from "../utils/jakartaDate";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * GET /api/owner-dashboard?month=YYYY-MM — OWNER only
 *
 * Every card of Dashboard Owner that has data today. Purchases, price
 * increases, waste, invoice numbers and inventory value follow `month`
 * (default: this month in Jakarta); `inventoryBasis` says which moment the
 * value is for. The restock list and idle stock are always as of now.
 */
export async function getOwnerDashboard(req: Request, res: Response) {
  try {
    const month = req.query.month ?? jakartaDay(new Date()).slice(0, 7);
    if (typeof month !== "string" || !MONTH_PATTERN.test(month)) {
      return res.status(400).json({ message: "Bulan harus berformat YYYY-MM." });
    }
    const { from, to } = jakartaMonthRange(month);
    const previous = jakartaMonthRange(shiftMonth(month, -1));

    const [
      purchases,
      previousPurchases,
      waste,
      priceIncreases,
      materialUsage,
      inventory,
      restock,
      idleStock,
      lastOpname,
    ] = await Promise.all([
      getPurchaseTotals(from, to),
      getPurchaseTotals(previous.from, previous.to),
      getWasteTotals(from, to),
      getPriceIncreases(from, to),
      getMaterialUsage(from, to),
      getInventoryForMonth(month),
      getRestockList(),
      getIdleStock(),
      getLastCompleteOpname(),
    ]);
    const compliance = await getAdminCompliance(purchases, waste.count, lastOpname);

    res.json({
      month,
      asOf: new Date(),
      purchases,
      previousPurchases: {
        total: previousPurchases.total,
        transactionCount: previousPurchases.transactionCount,
      },
      waste,
      priceIncreases,
      materialUsage,
      inventory: inventory.breakdown,
      inventoryBasis: inventory.basis,
      lastOpname,
      restock,
      idleStock,
      compliance,
    });
  } catch (error) {
    console.error("getOwnerDashboard error:", error);
    res.status(500).json({ message: "Gagal memuat Dashboard Owner." });
  }
}
