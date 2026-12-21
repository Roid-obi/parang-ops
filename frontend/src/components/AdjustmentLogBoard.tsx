import { useState, useMemo, useEffect } from "react";
import { Search, RotateCcw, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import TopBar from "./TopBar";
import PageHeader from "./PageHeader";
import ExportMenu from "./ExportMenu";
import { DatabaseTab } from "../types/navigation";
import { InventoryAdjustment, AdjustmentCategory } from "../types/inventoryAdjustment";
import { wasteReasonLabel } from "../types/waste";
import { Transaction } from "../types/transaction";
import { fetchWastedProducts } from "../api/transactions";
import { fetchAdjustments, deleteAdjustment } from "../api/inventoryAdjustments";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import NewAdjustmentModal from "./NewAdjustmentModal";
import { useRefreshOnShow } from "../context/PageActivityContext";

const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function periodRange(year: number, month: number | "") {
  if (month === "") return null;
  const from = new Date(year, month, 1, 0, 0, 0, 0);
  const to = new Date(year, month + 1, 0, 23, 59, 59, 999);
  return { from, to };
}

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Date", key: "date" },
  { header: "Item Name", key: "itemName" },
  { header: "Type", key: "itemType" },
  { header: "Quantity", key: "quantity" },
  { header: "Cost", key: "cost" },
  { header: "Reason", key: "reason" },
  { header: "Recorded By", key: "recordedBy" },
];

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(amount);
}

function getItemNameAndUnit(adj: InventoryAdjustment) {
  if (adj.itemType === "RAW" && adj.rawIngredient) {
    return { name: adj.rawIngredient.namaBahan, unit: adj.rawIngredient.satuan };
  } else if (adj.itemType === "PACKED" && adj.packedStock) {
    return { name: adj.packedStock.packName, unit: adj.packedStock.weightUnit };
  } else if (adj.itemType === "PREPARED" && adj.preparedIngredient) {
    return { name: adj.preparedIngredient.name, unit: adj.preparedIngredient.satuan };
  }
  return { name: "Unknown", unit: "" };
}

/** Waste: "Tumpah: kena senggol". Usage only has a note. */
function getReason(label: string | null, note: string | null) {
  return [label, note].filter(Boolean).join(": ");
}

interface LogRow {
  id: string;
  createdAt: string;
  name: string;
  itemType: string;
  quantity: number;
  unit: string;
  cost: number;
  reason: string;
  recordedBy: string;
  /** Finished products are transactions, which are never deleted. */
  canDelete: boolean;
}

function adjustmentRow(adj: InventoryAdjustment): LogRow {
  return {
    ...getItemNameAndUnit(adj),
    id: adj.id,
    createdAt: adj.createdAt,
    itemType: adj.itemType,
    quantity: adj.quantity,
    cost: adj.cost,
    reason: getReason(adj.category === "USAGE" ? null : wasteReasonLabel(adj.wasteReason), adj.reason),
    recordedBy: adj.recordedBy,
    canDelete: true,
  };
}

function productRow(transaction: Transaction): LogRow {
  return {
    id: transaction.id,
    createdAt: transaction.createdAt,
    name: transaction.menuName,
    itemType: "PRODUK JADI",
    quantity: transaction.quantity,
    unit: "porsi",
    cost: transaction.cogsAmount,
    reason: getReason(wasteReasonLabel(transaction.wasteReason), transaction.notes),
    recordedBy: transaction.recordedBy ?? "—",
    canDelete: false,
  };
}

async function fetchRows(category: AdjustmentCategory): Promise<LogRow[]> {
  const [adjustments, products] = await Promise.all([
    fetchAdjustments(category),
    category === "WASTE" ? fetchWastedProducts() : [],
  ]);
  return [...adjustments.map(adjustmentRow), ...products.map(productRow)].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

function toExportRow(row: LogRow) {
  return {
    date: new Date(row.createdAt).toLocaleString("en-GB"),
    itemName: row.name,
    itemType: row.itemType,
    quantity: `${row.quantity} ${row.unit}`,
    cost: formatCurrency(row.cost),
    reason: row.reason || "—",
    recordedBy: row.recordedBy,
  };
}

interface AdjustmentLogBoardProps {
  category: AdjustmentCategory;
  activePage: DatabaseTab;
  onNavigateTab: (page: DatabaseTab) => void;
}

export default function AdjustmentLogBoard({ category, activePage, onNavigateTab }: AdjustmentLogBoardProps) {
  const [items, setItems] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState<number | "">("");
  const [modalOpen, setModalOpen] = useState(false);

  const title = category === "USAGE" ? "Usage Log" : "Waste Log";

  const load = async () => {
    setLoading(true);
    try {
      setItems(await fetchRows(category));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `${title} gagal dimuat.`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [category]);
  useRefreshOnShow(load);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const range = periodRange(year, month);
    return items.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !item.reason.toLowerCase().includes(q)) {
        return false;
      }
      if (range) {
        const at = new Date(item.createdAt);
        if (at < range.from || at > range.to) return false;
      }
      return true;
    });
  }, [items, search, year, month]);

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this log? The deducted stock and cost will be restored to inventory.")) return;
    try {
      await deleteAdjustment(id);
      load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete log");
    }
  };

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={<>Main <span className="mx-1">›</span> Inventory</>}
            search={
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
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">{title}</h1>
            <div className="flex flex-wrap items-center gap-3">
              <ExportMenu 
                onExportExcel={() => exportToExcel(category.toLowerCase(), title, EXPORT_COLUMNS, visible.map(toExportRow))} 
                onExportPdf={() => exportToPdf(category.toLowerCase(), `${title} — Export`, EXPORT_COLUMNS, visible.map(toExportRow))} 
              />
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
              >
                <Plus className="w-4 h-4" />
                New Item
              </button>
            </div>
          </div>
        </PageHeader>

        <div className="flex flex-wrap items-end gap-6 bg-info-container rounded-lg px-5 py-4 mb-6">
          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">Year</span>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="input bg-white w-28">
              {YEAR_OPTIONS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">Month</span>
            <select value={month} onChange={(e) => setMonth(e.target.value === "" ? "" : Number(e.target.value))} className="input bg-white w-36">
              <option value="">All months</option>
              {MONTH_NAMES.map((name, idx) => <option key={name} value={idx}>{name}</option>)}
            </select>
          </label>
        </div>

        {loading && items.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading {title.toLowerCase()}...</p>
        ) : error ? (
          <p className="text-sm text-status-low">{error}</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-parang-subtle">No records match the current search or filters.</p>
        ) : (
          <div className="bg-white border border-parang-outline rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px] lg:min-w-0">
              <thead>
                <tr className="bg-gray-50 border-b border-parang-outline">
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Date</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Item</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Qty</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Cost Lost</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Reason</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase">Recorded By</th>
                  <th className="px-5 py-3 text-xs font-semibold text-parang-subtle uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parang-outline">
                {visible.map(item => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3 text-sm text-parang-neutral">
                      {new Date(item.createdAt).toLocaleDateString("en-GB")}
                    </td>
                    <td className="px-5 py-3 text-sm">
                      <div className="font-medium text-parang-text">{item.name}</div>
                      <div className="text-xs text-parang-subtle mt-0.5">{item.itemType}</div>
                    </td>
                    <td className="px-5 py-3 text-sm font-medium text-parang-text">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-5 py-3 text-sm font-medium text-status-error">
                      {formatCurrency(item.cost)}
                    </td>
                    <td className="px-5 py-3 text-sm text-parang-neutral max-w-[200px] truncate" title={item.reason}>
                      {item.reason || "—"}
                    </td>
                    <td className="px-5 py-3 text-sm text-parang-neutral">
                      {item.recordedBy}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {item.canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="text-parang-subtle hover:text-status-error"
                          title="Delete & Restore Stock"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </main>

      {modalOpen && (
        <NewAdjustmentModal 
          category={category} 
          onClose={() => setModalOpen(false)} 
          onSaved={load} 
        />
      )}
    </>
  );
}
