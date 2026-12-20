import { Request, Response } from "express";
import { getMonthlySummary } from "../services/monthlySummary";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * GET /api/integration/monthly-summary?month=YYYY-MM
 * For Kopi Parang Keuangan's Tutup Buku, with X-Integration-Key instead of
 * a login (middleware/integrationKey.ts). Read only.
 */
export async function getMonthlySummaryForKeuangan(req: Request, res: Response) {
  const month = req.query.month;
  if (typeof month !== "string" || !MONTH_PATTERN.test(month)) {
    return res.status(400).json({ message: "Bulan harus berformat YYYY-MM." });
  }
  try {
    res.json(await getMonthlySummary(month));
  } catch (error) {
    console.error("getMonthlySummaryForKeuangan error:", error);
    res.status(500).json({ message: "Gagal menyiapkan ringkasan bulanan Parang-ops." });
  }
}
