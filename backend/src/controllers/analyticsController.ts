import { Request, Response } from "express";
import prisma from "../prismaClient";
import { getPeriodRange, percentDelta, Period } from "../utils/analyticsPeriod";

const VALID_PERIODS: Period[] = ["daily", "weekly", "monthly"];

function parsePeriod(req: Request): Period {
  const p = (req.query.period as string) ?? "daily";
  return (VALID_PERIODS as string[]).includes(p) ? (p as Period) : "daily";
}

function cogsStatus(ratio: number): "HEALTHY" | "WARNING" | "CRITICAL" {
  if (ratio <= 30) return "HEALTHY";
  if (ratio <= 40) return "WARNING";
  return "CRITICAL";
}

export async function loadPeriodTotals(start: Date, end: Date) {
  const [saleAgg, allAgg, saleCount] = await Promise.all([
    prisma.transaction.aggregate({
      where: { category: "SALE", createdAt: { gte: start, lt: end } },
      _sum: { revenueAmount: true },
    }),
    prisma.transaction.aggregate({
      where: { createdAt: { gte: start, lt: end } },
      _sum: { cogsAmount: true },
    }),
    prisma.transaction.count({
      where: { category: "SALE", createdAt: { gte: start, lt: end } },
    }),
  ]);
  return {
    revenue: saleAgg._sum.revenueAmount ?? 0,
    cogsAll: allAgg._sum.cogsAmount ?? 0,
    saleCount,
  };
}

/**
 * GET /api/analytics/summary?period=daily|weekly|monthly
 * Powers the 4 metric cards: New Net Income, Average Sales (AOV),
 * Total Order, COGS Ratio — each with a delta vs. the equivalent
 * previous period (yesterday / last week / the prior 30 days).
 *
 * Net Income = SALE revenue − COGS across ALL categories, since
 * calibration/internal/waste consume ingredients (and therefore cost
 * money) without necessarily generating revenue.
 */
export async function getSummary(req: Request, res: Response) {
  try {
    const period = parsePeriod(req);
    const { start, end, previousStart, previousEnd } = getPeriodRange(period);

    const [current, previous] = await Promise.all([
      loadPeriodTotals(start, end),
      loadPeriodTotals(previousStart, previousEnd),
    ]);

    const netIncome = current.revenue - current.cogsAll;
    const previousNetIncome = previous.revenue - previous.cogsAll;

    const aov = current.saleCount > 0 ? current.revenue / current.saleCount : 0;
    const previousAov = previous.saleCount > 0 ? previous.revenue / previous.saleCount : 0;

    const cogsRatio = current.revenue > 0 ? (current.cogsAll / current.revenue) * 100 : 0;

    res.json({
      period,
      netIncome: {
        value: Math.round(netIncome),
        deltaPercent: percentDelta(netIncome, previousNetIncome),
      },
      averageSales: {
        value: Math.round(aov),
        deltaPercent: percentDelta(aov, previousAov),
      },
      totalOrders: {
        value: current.saleCount,
        deltaPercent: percentDelta(current.saleCount, previous.saleCount),
      },
      cogsRatio: {
        value: Math.round(cogsRatio * 10) / 10,
        status: cogsStatus(cogsRatio),
      },
    });
  } catch (error) {
    console.error("getSummary error:", error);
    res.status(500).json({ message: "Failed to fetch sales summary" });
  }
}

const CHART_VIEWS = [
  "overall_sales",
  "net_income_breakdown",
  "aov_distribution",
  "orders_by_session",
  "cogs_breakdown",
] as const;
type ChartView = (typeof CHART_VIEWS)[number];

export async function buildOverallSalesSeries(period: Period, start: Date, end: Date) {
  const sales = await prisma.transaction.findMany({
    where: { category: "SALE", createdAt: { gte: start, lt: end } },
    select: { createdAt: true, revenueAmount: true },
  });

  if (period === "daily") {
    const buckets = Array.from({ length: 24 }, (_, h) => ({
      label: `${String(h).padStart(2, "0")}:00`,
      value: 0,
    }));
    for (const s of sales) {
      buckets[s.createdAt.getHours()].value += s.revenueAmount;
    }
    return buckets;
  }

  if (period === "weekly") {
    const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const buckets = dayLabels.map((label) => ({ label, value: 0 }));
    for (const s of sales) {
      const jsDay = s.createdAt.getDay(); // 0 = Sunday
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      buckets[idx].value += s.revenueAmount;
    }
    return buckets;
  }

  // monthly: 30 rolling daily buckets from `start`
  const dayMs = 24 * 60 * 60 * 1000;
  const buckets = Array.from({ length: 30 }, (_, i) => ({
    label: new Date(start.getTime() + i * dayMs).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
    }),
    value: 0,
  }));
  for (const s of sales) {
    const diffDays = Math.floor((s.createdAt.getTime() - start.getTime()) / dayMs);
    if (diffDays >= 0 && diffDays < 30) buckets[diffDays].value += s.revenueAmount;
  }
  return buckets;
}

const SEGMENT_LABELS: Record<string, string> = {
  ESPRESSO_BASED: "Espresso-Based",
  NON_COFFEE: "Non-Coffee & Mocktails",
  PASTRY_FOOD: "Pastry & Food",
};

async function buildNetIncomeBreakdown(start: Date, end: Date) {
  const sales = await prisma.transaction.findMany({
    where: { category: "SALE", createdAt: { gte: start, lt: end } },
    select: { revenueAmount: true, cogsAmount: true, menu: { select: { segment: true } } },
  });

  const totals: Record<string, number> = {
    ESPRESSO_BASED: 0,
    NON_COFFEE: 0,
    PASTRY_FOOD: 0,
  };
  for (const s of sales) {
    const segment = s.menu?.segment ?? "ESPRESSO_BASED";
    totals[segment] += s.revenueAmount - s.cogsAmount;
  }
  const totalMargin = Object.values(totals).reduce((a, b) => a + b, 0);

  return Object.entries(totals).map(([segment, value]) => ({
    segment,
    label: SEGMENT_LABELS[segment],
    value: Math.round(value),
    percent: totalMargin !== 0 ? Math.round((value / totalMargin) * 1000) / 10 : 0,
  }));
}

/** Ticket size thresholds, per the spec: Small < Rp 30,000, Medium
 * Rp 30,000–70,000, Large > Rp 70,000. Each SALE transaction is
 * treated as one "ticket" — the data model doesn't yet group multiple
 * line items under one customer order (that arrives with Stage C's
 * POS orders), so this is a reasonable approximation for now. */
async function buildAovDistribution(start: Date, end: Date) {
  const sales = await prisma.transaction.findMany({
    where: { category: "SALE", createdAt: { gte: start, lt: end } },
    select: { revenueAmount: true },
  });

  let small = 0,
    medium = 0,
    large = 0;
  for (const s of sales) {
    if (s.revenueAmount < 30000) small++;
    else if (s.revenueAmount <= 70000) medium++;
    else large++;
  }
  const total = sales.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);

  return [
    { bucket: "SMALL", label: "Small Tickets (< Rp 30,000)", count: small, percent: pct(small) },
    {
      bucket: "MEDIUM",
      label: "Medium Tickets (Rp 30,000 - 70,000)",
      count: medium,
      percent: pct(medium),
    },
    { bucket: "LARGE", label: "Large Tickets (> Rp 70,000)", count: large, percent: pct(large) },
  ];
}

const SESSION_LABELS: Record<string, string> = {
  MORNING: "Morning (07:00-12:00)",
  LUNCH_AFTERNOON: "Lunch & Afternoon (12:00-16:00)",
  GOLDEN_HOURS: "Golden Hours (16:00-19:00)",
  NIGHT: "Night (19:00-23:00)",
};

/** Buckets orders into the cafe's 4 operational sessions. Hours
 * outside 07:00–23:00 (rare — a very early/late manual entry) fall
 * back into the Night bucket rather than being dropped. */
async function buildOrdersBySession(start: Date, end: Date) {
  const sales = await prisma.transaction.findMany({
    where: { category: "SALE", createdAt: { gte: start, lt: end } },
    select: { createdAt: true },
  });

  const counts: Record<string, number> = {
    MORNING: 0,
    LUNCH_AFTERNOON: 0,
    GOLDEN_HOURS: 0,
    NIGHT: 0,
  };
  for (const s of sales) {
    const h = s.createdAt.getHours();
    if (h >= 7 && h < 12) counts.MORNING++;
    else if (h >= 12 && h < 16) counts.LUNCH_AFTERNOON++;
    else if (h >= 16 && h < 19) counts.GOLDEN_HOURS++;
    else counts.NIGHT++;
  }
  const total = sales.length;

  return Object.entries(counts).map(([session, count]) => ({
    session,
    label: SESSION_LABELS[session],
    count,
    percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
  }));
}

const COGS_GROUP_LABELS: Record<string, string> = {
  COFFEE_DAIRY: "Coffee Beans & Dairy/Milk",
  SYRUPS_INGREDIENTS: "Syrups & Ingredients",
  WASTE_CALIBRATION: "Waste & Calibration Loss",
};

/** Coffee Beans/Dairy and Syrups/Ingredients come from ingredient
 * cost snapshots on SALE and INTERNAL transactions (grouped by each
 * RawIngredient's costGroup); Waste & Calibration Loss comes from the
 * *category* of the transaction instead, regardless of which
 * ingredients were involved — keeping the three slices mutually
 * exclusive and summing to the period's total COGS. */
async function buildCogsBreakdown(start: Date, end: Date) {
  const [coffeeDairy, syrups, wasteCalibration] = await Promise.all([
    prisma.transactionIngredient.aggregate({
      where: {
        costGroup: "COFFEE_DAIRY",
        transaction: { category: { in: ["SALE", "INTERNAL"] }, createdAt: { gte: start, lt: end } },
      },
      _sum: { costAtUse: true },
    }),
    prisma.transactionIngredient.aggregate({
      where: {
        costGroup: "SYRUPS_INGREDIENTS",
        transaction: { category: { in: ["SALE", "INTERNAL"] }, createdAt: { gte: start, lt: end } },
      },
      _sum: { costAtUse: true },
    }),
    prisma.transaction.aggregate({
      where: { category: { in: ["WASTE", "CALIBRATION"] }, createdAt: { gte: start, lt: end } },
      _sum: { cogsAmount: true },
    }),
  ]);

  const values: Record<string, number> = {
    COFFEE_DAIRY: coffeeDairy._sum.costAtUse ?? 0,
    SYRUPS_INGREDIENTS: syrups._sum.costAtUse ?? 0,
    WASTE_CALIBRATION: wasteCalibration._sum.cogsAmount ?? 0,
  };
  const total = Object.values(values).reduce((a, b) => a + b, 0);

  return Object.entries(values).map(([group, value]) => ({
    group,
    label: COGS_GROUP_LABELS[group],
    value,
    percent: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
  }));
}

/**
 * GET /api/analytics/chart?view=<view>&period=daily|weekly|monthly
 * One endpoint for whichever chart state the dashboard is currently
 * in — "overall_sales" is the default view; clicking a metric card
 * switches `view` to that card's breakdown.
 */
export async function getChart(req: Request, res: Response) {
  try {
    const period = parsePeriod(req);
    const view = req.query.view as string;
    if (!CHART_VIEWS.includes(view as ChartView)) {
      return res.status(400).json({ message: `view must be one of ${CHART_VIEWS.join(", ")}` });
    }
    const { start, end } = getPeriodRange(period);

    switch (view as ChartView) {
      case "overall_sales":
        return res.json({
          view,
          period,
          points: await buildOverallSalesSeries(period, start, end),
        });
      case "net_income_breakdown":
        return res.json({
          view,
          period,
          segments: await buildNetIncomeBreakdown(start, end),
        });
      case "aov_distribution":
        return res.json({
          view,
          period,
          buckets: await buildAovDistribution(start, end),
        });
      case "orders_by_session":
        return res.json({
          view,
          period,
          sessions: await buildOrdersBySession(start, end),
        });
      case "cogs_breakdown":
        return res.json({
          view,
          period,
          groups: await buildCogsBreakdown(start, end),
        });
    }
  } catch (error) {
    console.error("getChart error:", error);
    res.status(500).json({ message: "Failed to fetch chart data" });
  }
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  QRIS: "QRIS / E-Wallet",
  EDC: "Debit / Credit Cards",
  CASH: "Cash",
};

/**
 * GET /api/analytics/payment-conversion?period=daily|weekly|monthly
 * Standalone horizontal bar breakdown, sorted descending by share.
 * Scoped to the same Daily/Weekly/Monthly period as the main chart,
 * but — per the spec calling it "standalone, non-clickable" — never
 * changes shape based on which metric card is active.
 */
export async function getPaymentConversion(req: Request, res: Response) {
  try {
    const period = parsePeriod(req);
    const { start, end } = getPeriodRange(period);

    const sales = await prisma.transaction.findMany({
      where: {
        category: "SALE",
        createdAt: { gte: start, lt: end },
        paymentMethod: { not: null },
      },
      select: { paymentMethod: true },
    });

    // Bank Transfer is no longer an accepted payment channel — filtered
    // out here (rather than in the query, to keep this simple/safe)
    // so it never contributes to `total`/percentages, and dropped from
    // `counts` so it never renders as a permanent (or stray historical)
    // 0% row on the Channel Distribution chart.
    const acceptedSales = sales.filter((s) => s.paymentMethod !== "TRANSFER");

    const counts: Record<string, number> = { QRIS: 0, CASH: 0, EDC: 0 };
    for (const s of acceptedSales) {
      if (s.paymentMethod) counts[s.paymentMethod]++;
    }
    const total = acceptedSales.length;

    const methods = Object.entries(counts)
      .map(([method, count]) => ({
        method,
        label: PAYMENT_METHOD_LABELS[method],
        count,
        percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    res.json({ period, methods });
  } catch (error) {
    console.error("getPaymentConversion error:", error);
    res.status(500).json({ message: "Failed to fetch payment conversion data" });
  }
}
