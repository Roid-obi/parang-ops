import { useEffect, useState } from "react";
import { ArrowRight, ListChecks, Pencil, Search, X } from "lucide-react";
import { fetchSupplierById } from "../../api/suppliers";
import { SupplierDetail } from "../../types/supplier";
import { categoryPillClasses } from "../../utils/categoryPillColor";
import SupplierStatusBadge from "./SupplierStatusBadge";
import SupplierInfoCard from "./SupplierInfoCard";
import SupplierStatsCard from "./SupplierStatsCard";
import { useDebouncedValue } from "../../utils/useDebouncedValue";

interface SupplierDetailsModalProps {
  supplierId: string;
  onClose: () => void;
  /** Opens the existing Edit Supplier modal, pre-filled — "Edit
   * Notes" doesn't get its own standalone editor; it reuses the same
   * Basic Information form the New/Edit Supplier modal already has,
   * since notes is just one more field on that same record. */
  onEditNotes: () => void;
  /** Navigates to Stock List for "View in Stock List" — same
   * shortcut-button idea as Category List's own Detail modal
   * (Recommended Improvements section), without deep-linking a
   * supplier filter Stock List doesn't have. */
  onViewInStockList: () => void;
}

export default function SupplierDetailsModal({
  supplierId,
  onClose,
  onEditNotes,
  onViewInStockList,
}: SupplierDetailsModalProps) {
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  useEffect(() => {
    setLoading(true);
    fetchSupplierById(supplierId, debouncedSearch)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load supplier"))
      .finally(() => setLoading(false));
    // Re-fetches per keystroke — same simplicity tradeoff as Category
    // List's own Detail modal (fine at this app's data scale).
  }, [supplierId, debouncedSearch]);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-parang-text">
              {loading ? "Loading..." : detail?.supplierName}
            </h2>
            {detail && <SupplierStatusBadge status={detail.status} />}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <p className="px-4 sm:px-6 py-8 text-sm text-parang-subtle">Loading supplier...</p>
        ) : error ? (
          <p className="px-4 sm:px-6 py-8 text-sm text-status-low">{error}</p>
        ) : detail ? (
          <>
            <div className="px-4 sm:px-6 pt-5 grid grid-cols-3 gap-4 shrink-0">
              <SupplierInfoCard supplier={detail} />
              <SupplierStatsCard stats={detail.stats} />

              <div className="bg-accent-primary/5 rounded-lg border border-parang-outline/20 p-4 flex flex-col">
                <div className="flex items-center gap-2 mb-3">
                  <ListChecks className="w-4 h-4 text-accent-primary" />
                  <span className="text-xs font-bold uppercase tracking-wide text-accent-primary">
                    Notes
                  </span>
                </div>
                <p className="text-sm italic text-parang-text flex-1">
                  {detail.notes ? `"${detail.notes}"` : "No notes yet."}
                </p>
                <button
                  type="button"
                  onClick={onEditNotes}
                  className="flex items-center gap-1.5 text-sm font-medium text-accent-primary hover:underline mt-3 self-start"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Notes
                </button>
              </div>
            </div>

            <div className="px-4 sm:px-6 pt-5 flex items-center justify-between gap-4 shrink-0">
              <h3 className="font-bold text-parang-text">Linked Stock List</h3>
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full text-sm outline-none bg-transparent"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-4 overflow-y-auto flex-1">
              <div className="rounded-lg border border-parang-outline/30 overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[480px] lg:min-w-0">
                  <thead>
                    <tr className="bg-accent-primary/5 text-left text-xs uppercase tracking-wide text-parang-subtle">
                      <th className="px-4 py-2.5 font-semibold">Inventory Type</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold">Item Name</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-center text-parang-subtle">
                          No linked stock items.
                        </td>
                      </tr>
                    ) : (
                      detail.items.map((item, idx) => (
                        <tr key={item.id} className={idx > 0 ? "border-t border-parang-divider" : ""}>
                          <td className="px-4 py-3 text-parang-text whitespace-nowrap">
                            {item.inventoryType || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {item.category ? (
                              <span
                                className={`inline-block text-xs font-medium px-2.5 py-1 rounded-full ${categoryPillClasses(
                                  item.category
                                )}`}
                              >
                                {item.category}
                              </span>
                            ) : (
                              <span className="text-parang-subtle">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-semibold text-parang-text whitespace-nowrap">
                            {item.namaBahan}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </div>

            <div className="flex justify-end px-4 sm:px-6 py-4 border-t border-parang-divider shrink-0">
              <button
                type="button"
                onClick={onViewInStockList}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                View in Stock List
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
