import { useEffect, useState } from "react";
import { Zap, Clock } from "lucide-react";
import { simulateIncomingOrder, fetchMockOrders } from "../api/pos";
import { MockPosOrder, MOCK_ORDER_STATUS_STYLES } from "../types/pos";

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

interface MockPosPanelProps {
  /** Bump this from the parent whenever an SSE "pos-update" event
   * arrives, so this panel's own list stays in sync even when the
   * change came from a different simulate/sync action. */
  refreshSignal: number;
  /** Tells the parent to reload transactions/dashboard after this
   * panel creates or recovers an order. */
  onActivity: () => void;
}

export default function MockPosPanel({ refreshSignal, onActivity }: MockPosPanelProps) {
  const [orders, setOrders] = useState<MockPosOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const items = await fetchMockOrders(8);
      setOrders(items);
    } catch (err) {
      console.error("Failed to load mock POS orders:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  async function handleSimulate(forceDelay: boolean) {
    setSimulating(true);
    setMessage(null);
    try {
      const result = await simulateIncomingOrder(forceDelay);
      setMessage(
        result.delivered
          ? `Order ${result.mockOrder.invoiceNumber} arrived live — inventory and dashboard updated instantly.`
          : `Order ${result.mockOrder.invoiceNumber} is pending — its webhook was simulated as delayed/dropped. Try "Manual Sync" above to recover it.`
      );
      load();
      onActivity();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to simulate order.");
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-parang-outline/30 shadow-sm p-6 mb-6">
      <div className="flex items-center justify-between mb-1 gap-4">
        <div>
          <h2 className="font-semibold text-parang-text">Simulated POS Orders</h2>
          <p className="text-xs text-parang-subtle">
            Stage C testing harness — stands in for the real Majoo webhook/API
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSimulate(false)}
            disabled={simulating}
            className="flex items-center gap-2 px-3 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            Simulate Incoming Order
          </button>
          <button
            type="button"
            onClick={() => handleSimulate(true)}
            disabled={simulating}
            title="Forces this order's webhook to simulate a drop/delay, for testing Manual Sync"
            className="flex items-center gap-2 px-3 py-2 rounded-md border border-parang-outline text-sm font-medium text-parang-text hover:bg-gray-50 disabled:opacity-50"
          >
            <Clock className="w-3.5 h-3.5" />
            Simulate Delayed Order
          </button>
        </div>
      </div>

      {message && (
        <p className="text-sm text-parang-text bg-info-container rounded-md px-3 py-2 mt-3">
          {message}
        </p>
      )}

      <div className="mt-4 space-y-2">
        {loading ? (
          <p className="text-sm text-parang-subtle">Loading...</p>
        ) : orders.length === 0 ? (
          <p className="text-sm text-parang-subtle">
            No simulated orders yet — click "Simulate Incoming Order" to generate one.
          </p>
        ) : (
          orders.map((o) => {
            const style = MOCK_ORDER_STATUS_STYLES[o.status];
            return (
              <div
                key={o.id}
                className="flex items-center justify-between text-sm px-3 py-2 rounded-md bg-gray-50/60 gap-3"
              >
                <span className="font-mono text-parang-subtle w-40 shrink-0 truncate">
                  {o.invoiceNumber}
                </span>
                <span className="flex-1 text-parang-text truncate">
                  {o.quantity}x {o.menuName}
                </span>
                <span className="font-mono text-parang-text w-24 text-right shrink-0">
                  {formatRupiah(o.revenueAmount)}
                </span>
                <span className="text-parang-subtle w-20 text-right shrink-0 font-mono">
                  {formatTime(o.createdAt)}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-1 rounded-full w-40 text-center shrink-0 ${style.className}`}
                >
                  {style.label}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
