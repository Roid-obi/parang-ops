import { useCallback, useEffect, useState } from "react";
import { Search, SlidersHorizontal, Download, Plus, ShoppingBag } from "lucide-react";
import Sidebar from "../components/Sidebar";
import InventoryTabs from "../components/InventoryTabs";
import PurchaseItemCard from "../components/purchase/PurchaseItemCard";
import NewPurchaseModal from "../components/purchase/NewPurchaseModal";
import UnplannedPurchaseModal from "../components/purchase/UnplannedPurchaseModal";
import { fetchInventoryItems } from "../api/inventoryItems";
import { InventoryItemSummary } from "../types/purchase";

const PAGE_SIZE = 6;

export default function StockPurchasePage() {
  const [items, setItems] = useState<InventoryItemSummary[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [newPurchaseOpen, setNewPurchaseOpen] = useState(false);
  const [unplannedOpen, setUnplannedOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchInventoryItems(search, page, PAGE_SIZE);
      setItems(data.items);
      setTotal(data.pagination.total);
    } catch (err) {
      console.error("Failed to load inventory items:", err);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar />

      <main className="flex-1 min-w-0 px-10 py-8">
        <p className="text-xs tracking-wide text-parang-subtle uppercase mb-2 font-mono">
          Inventory <span className="mx-1">›</span> Database
        </p>

        <div className="flex items-center justify-between mb-6">
          <h1 className="text-3xl font-bold text-parang-text">Stock Purchase</h1>
          <div className="flex items-center gap-3">
            <button className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50">
              <Download className="w-4 h-4" />
              Export
            </button>
            <button
              onClick={() => setUnplannedOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              <ShoppingBag className="w-4 h-4" />
              Unplanned Purchase
            </button>
            <button
              onClick={() => setNewPurchaseOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-parang-text text-white text-sm font-medium hover:bg-parang-textDeep"
            >
              <Plus className="w-4 h-4" />
              New Purchase
            </button>
          </div>
        </div>

        {/* Tabs */}
        <InventoryTabs />

        {/* Search + Filters */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white">
            <Search className="w-4 h-4 text-parang-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search..."
              className="flex-1 text-sm outline-none placeholder:text-parang-subtle bg-transparent"
            />
          </div>
          <button className="flex items-center gap-2 px-4 py-2.5 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50">
            <SlidersHorizontal className="w-4 h-4" />
            Filters
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-parang-subtle">Loading...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-parang-subtle">
            No items yet — use "New Purchase" or "Unplanned Purchase" to record your first delivery.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((item) => (
              <PurchaseItemCard key={item.id} item={item} />
            ))}
          </div>
        )}

        <p className="text-sm text-parang-subtle font-mono mt-6 pt-6 border-t border-parang-divider">
          Showing {items.length} of {total} items
        </p>
      </main>

      {newPurchaseOpen && (
        <NewPurchaseModal onClose={() => setNewPurchaseOpen(false)} onSaved={load} />
      )}
      {unplannedOpen && (
        <UnplannedPurchaseModal onClose={() => setUnplannedOpen(false)} onSaved={load} />
      )}
    </div>
  );
}
