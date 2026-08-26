export type Period = "daily" | "weekly" | "monthly";

export interface SummaryCardMetric {
  value: number;
  deltaPercent: number;
}

export interface SalesSummary {
  period: Period;
  netIncome: SummaryCardMetric;
  averageSales: SummaryCardMetric;
  totalOrders: SummaryCardMetric;
  cogsRatio: { value: number; status: "HEALTHY" | "WARNING" | "CRITICAL" };
}

/** Which chart is currently shown in the main chart card. "overall_sales"
 * is the default; clicking a metric card switches to that card's view,
 * clicking it again switches back to "overall_sales". */
export type ChartView =
  | "overall_sales"
  | "net_income_breakdown"
  | "aov_distribution"
  | "orders_by_session"
  | "cogs_breakdown";

export interface ChartPoint {
  label: string;
  value: number;
}
export interface NetIncomeSegment {
  segment: string;
  label: string;
  value: number;
  percent: number;
}
export interface AovBucket {
  bucket: string;
  label: string;
  count: number;
  percent: number;
}
export interface OrderSession {
  session: string;
  label: string;
  count: number;
  percent: number;
}
export interface CogsGroup {
  group: string;
  label: string;
  value: number;
  percent: number;
}

export interface OverallSalesChartData {
  view: "overall_sales";
  period: Period;
  points: ChartPoint[];
}
export interface NetIncomeChartData {
  view: "net_income_breakdown";
  period: Period;
  segments: NetIncomeSegment[];
}
export interface AovChartData {
  view: "aov_distribution";
  period: Period;
  buckets: AovBucket[];
}
export interface OrdersChartData {
  view: "orders_by_session";
  period: Period;
  sessions: OrderSession[];
}
export interface CogsChartData {
  view: "cogs_breakdown";
  period: Period;
  groups: CogsGroup[];
}

export type ChartData =
  | OverallSalesChartData
  | NetIncomeChartData
  | AovChartData
  | OrdersChartData
  | CogsChartData;

export interface PaymentConversionMethod {
  method: string;
  label: string;
  count: number;
  percent: number;
}
export interface PaymentConversionData {
  period: Period;
  methods: PaymentConversionMethod[];
}
