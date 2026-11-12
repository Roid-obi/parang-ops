import { useEffect, useState } from "react";
import { ClipboardList, X, AlertTriangle } from "lucide-react";
import { RawIngredient } from "../types/ingredient";
import { fetchStockStatusOverview } from "../api/ingredients";

function formatDate(iso?: string | null) {
  if (!iso) return "DD/MM/YYYY";
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** The line under an item's name. Prefers the linked
 * InventoryCategory — the same Inventory Type / Category pair Stock
 * List's first two columns and the Repacked Stock cards show — and
 * falls back to the legacy free-text fields for older rows that were
 * never linked to one. Returns "" when there's genuinely nothing, so
 * the caller can render no line at all rather than a bare dash. */
function categoryLabel(item: RawIngredient): string {
  return (
    [item.inventoryCategory?.inventoryType, item.inventoryCategory?.name]
      .filter(Boolean)
      .join(" / ") ||
    [item.stockCategory, item.subKategori].filter(Boolean).join(" / ")
  );
}

interface StockStatusModalProps {
  onClose: () => void;
}

export default function StockStatusModal({ onClose }: StockStatusModalProps) {
  const [available, setAvailable] = useState<RawIngredient[]>([]);
  const [critical, setCritical] = useState<RawIngredient[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStockStatusOverview()
      .then((data) => {
        setAvailable(data.available);
        setCritical(data.critical);
      })
      .catch((err) => console.error("Failed to load stock status:", err))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl animate-scale-in max-h-[85vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <div className="flex items-center gap-3">
            <ClipboardList className="w-5 h-5 text-parang-text" />
            <h2 className="text-lg font-bold text-parang-text">Stock Status Overview</h2>
          </div>
          <button type="button" onClick={onClose} className="text-parang-subtle hover:text-parang-text" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-parang-subtle p-6">Loading stock status...</p>
        ) : (
          /* `min-h-0` on the grid AND on each column is what actually
             makes the two lists scroll: a flex/grid child defaults to
             `min-height: auto`, so without it the columns grow to their
             full content height, the inner `flex-1 overflow-y-auto`
             never gets a definite height to scroll within, and the rows
             below the fold were simply clipped by the modal. */
          <div className="grid grid-cols-1 grid-rows-2 sm:grid-cols-2 sm:grid-rows-1 flex-1 min-h-0 overflow-hidden">
            {/* Available Stocks */}
            <div className="flex flex-col min-h-0 border-b sm:border-b-0 sm:border-r border-parang-divider">
              <div className="flex items-center justify-between px-5 py-3 bg-info-container/40">
                <span className="flex items-center gap-2 text-sm font-semibold text-parang-text">
                  <span className="w-2 h-2 rounded-full bg-status-instock" />
                  AVAILABLE STOCKS
                </span>
                <span className="text-xs font-bold bg-status-instockBg text-status-instock px-2.5 py-1 rounded-full">
                  {available.length} ITEMS
                </span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-parang-divider">
                {available.length === 0 ? (
                  <p className="text-sm text-parang-subtle p-5">No items to show.</p>
                ) : (
                  available.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="font-medium text-parang-text">{item.namaBahan}</p>
                        {/* No placeholder dash when the item has no
                            category — an empty line reads cleaner than
                            a lone "—" under the name. */}
                        {categoryLabel(item) && (
                          <p className="text-xs text-parang-subtle">{categoryLabel(item)}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-parang-text">
                          {item.stok} {item.satuan}
                        </p>
                        <p className="text-xs text-parang-subtle">
                          Purchase Date: {formatDate(item.tanggalBeli)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Critical Depletion */}
            <div className="flex flex-col min-h-0">
              <div className="flex items-center justify-between px-5 py-3 bg-status-lowBg/60">
                <span className="flex items-center gap-2 text-sm font-semibold text-status-low">
                  <span className="w-2 h-2 rounded-full bg-status-low" />
                  CRITICAL DEPLETION
                </span>
                <span className="text-xs font-bold bg-status-low text-white px-2.5 py-1 rounded-full">
                  {critical.length} ITEMS
                </span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-parang-divider">
                {critical.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
                    <AlertTriangle className="w-6 h-6 text-parang-outline" />
                    <p className="text-sm text-parang-subtle">No other items below threshold</p>
                  </div>
                ) : (
                  critical.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="font-medium text-parang-text">{item.namaBahan}</p>
                        {/* No placeholder dash when the item has no
                            category — an empty line reads cleaner than
                            a lone "—" under the name. */}
                        {categoryLabel(item) && (
                          <p className="text-xs text-parang-subtle">{categoryLabel(item)}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-status-low">
                          {item.stok} {item.satuan}
                        </p>
                        <p className="text-xs text-parang-subtle">
                          Purchase Date: {formatDate(item.tanggalBeli)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
