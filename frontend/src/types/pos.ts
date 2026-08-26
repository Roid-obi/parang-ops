import { PaymentMethod, Transaction } from "./transaction";

export type MockOrderStatus = "LIVE" | "PENDING" | "RECOVERED";

export interface MockPosOrder {
  id: string;
  invoiceNumber: string;
  menuId: string;
  menuName: string;
  quantity: number;
  paymentMethod: PaymentMethod;
  revenueAmount: number;
  deliveredViaWebhook: boolean;
  createdAt: string;
  status: MockOrderStatus;
}

export interface SimulateOrderResult {
  mockOrder: MockPosOrder;
  delivered: boolean;
  transaction: Transaction | null;
}

export interface ManualSyncResult {
  checked: number;
  alreadySynced: number;
  newlyInjected: number;
}

export const MOCK_ORDER_STATUS_STYLES: Record<
  MockOrderStatus,
  { label: string; className: string }
> = {
  LIVE: { label: "LIVE (webhook)", className: "bg-status-instockBg text-status-instock" },
  PENDING: { label: "PENDING (delayed)", className: "bg-amber-100 text-amber-800" },
  RECOVERED: { label: "RECOVERED (manual sync)", className: "bg-blue-50 text-blue-700" },
};
