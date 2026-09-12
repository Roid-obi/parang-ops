import { API_URL } from "./config";
import {
  ChartData,
  ChartView,
  PaymentConversionData,
  Period,
  SalesSummary,
} from "../types/analytics";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchSalesSummary(period: Period): Promise<SalesSummary> {
  const res = await fetch(`${API_URL}/api/analytics/summary?period=${period}`);
  return handleResponse(res);
}

export async function fetchChart(view: ChartView, period: Period): Promise<ChartData> {
  const res = await fetch(`${API_URL}/api/analytics/chart?view=${view}&period=${period}`);
  return handleResponse(res);
}

export async function fetchPaymentConversion(
  period: Period
): Promise<PaymentConversionData> {
  const res = await fetch(`${API_URL}/api/analytics/payment-conversion?period=${period}`);
  return handleResponse(res);
}
