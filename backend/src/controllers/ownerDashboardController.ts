import { Request, Response } from "express";
import { getAdminCompliance } from "../services/adminCompliance";
import { getInventoryBreakdown } from "../services/inventoryValue";
import { getPurchaseTotals } from "../services/purchaseTotals";
import { getRestockList } from "../services/restockList";
import { jakartaDay, jakartaMonthRange, shiftMonth } from "../utils/jakartaDate";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * GET /api/owner-dashboard?month=YYYY-MM — OWNER only
 *
 * Every card of Dashboard Owner that has data today. Purchases, waste and
 * invoice numbers follow `month` (default: this month in Jakarta). Stock
 * figures are always as of now: no value per date exists before stock
 * opname does.
 */
export async function getOwnerDashboard(req: Request, res: Response) {
  try {
    const month = req.query.month ?? jakartaDay(new Date()).slice(0, 7);
    if (typeof month !== "string" || !MONTH_PATTERN.test(month)) {
      return res.status(400).json({ message: "Bulan harus berformat YYYY-MM." });
    }
    const { from, to } = jakartaMonthRange(month);
    const previous = jakartaMonthRange(shiftMonth(month, -1));

    const [purchases, previousPurchases, inventory, restock] = await Promise.all([
      getPurchaseTotals(from, to),
      getPurchaseTotals(previous.from, previous.to),
      getInventoryBreakdown(),
      getRestockList(),
    ]);
    const compliance = await getAdminCompliance(from, to, purchases);

    res.json({
      month,
      asOf: new Date(),
      purchases,
      previousPurchases: {
        total: previousPurchases.total,
        transactionCount: previousPurchases.transactionCount,
      },
      inventory,
      restock,
      compliance,
    });
  } catch (error) {
    console.error("getOwnerDashboard error:", error);
    res.status(500).json({ message: "Gagal memuat Dashboard Owner." });
  }
}
