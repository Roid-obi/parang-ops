import { useCallback, useEffect, useState } from "react";
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import SupplierTable from "../components/suppliers/SupplierTable";
import SupplierToolbar from "../components/suppliers/SupplierToolbar";
import SupplierFilters from "../components/suppliers/SupplierFilters";
import NewSupplierModal from "../components/suppliers/NewSupplierModal";
import SupplierDetailsModal from "../components/suppliers/SupplierDetailsModal";
import ResetConfirmModal from "../components/ResetConfirmModal";
import {
  deleteSupplier,
  fetchAllSuppliers,
  fetchSupplierById,
  fetchSupplierFilterOptions,
  fetchSuppliers,
  resetSuppliersData,
} from "../api/suppliers";
import { exportToExcel, exportToPdf, ExportColumn } from "../utils/exportTable";
import {
  EMPTY_SUPPLIER_FILTERS,
  NewSupplierForm,
  Supplier,
  SupplierFilterOptions,
  SupplierFilterState,
} from "../types/supplier";
import { DatabaseTab } from "../types/navigation";
import { useDebouncedValue } from "../utils/useDebouncedValue";
import { useRefreshOnShow } from "../context/PageActivityContext";

const PAGE_SIZE = 20;

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Supplier Name", key: "supplierName" },
  { header: "Total Items", key: "totalItems" },
  { header: "Contact Person", key: "contactPerson" },
  { header: "Phone", key: "phone" },
  { header: "Status", key: "status" },
];

function countActiveFilters(filters: SupplierFilterState) {
  let count = 0;
  if (filters.status.length) count++;
  if (filters.contactPerson) count++;
  if (filters.inventoryType) count++;
  if (filters.category) count++;
  return count;
}

interface SuppliersPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Suppliers — Master Data's own master list for supplier records.
 * Supplier never owns Inventory Type/Category data itself; every
 * table/modal here always reads that live off whichever Stock List
 * item(s) are linked (see schema.prisma's comment on Supplier/
 * SupplierInventory).
 */
export default function SuppliersPage({ onNavigateTab }: SuppliersPageProps) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [filterOptions, setFilterOptions] = useState<SupplierFilterOptions>({
    contactPersons: [],
    inventoryTypes: [],
    categories: [],
  });
  const [filters, setFilters] = useState<SupplierFilterState>(EMPTY_SUPPLIER_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editingLinkedItems, setEditingLinkedItems] = useState<NewSupplierForm["stockItemDetails"]>([]);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSuppliers(debouncedSearch, page, PAGE_SIZE, filters);
      setSuppliers(data.items);
      setTotalPages(data.pagination.totalPages || 1);
    } catch (err) {
      console.error("Failed to load suppliers:", err);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, filters]);

  useEffect(() => {
    load();
  }, [load]);


  useRefreshOnShow(load);

  useEffect(() => {
    fetchSupplierFilterOptions()
      .then(setFilterOptions)
      .catch((err) => console.error("Failed to load supplier filter options:", err));
  }, []);

  function applyFilters(next: SupplierFilterState) {
    setFilters(next);
    setFilterPanelOpen(false);
    setPage(1);
  }

  function resetFilters() {
    setFilters(EMPTY_SUPPLIER_FILTERS);
    setFilterPanelOpen(false);
    setPage(1);
  }

  async function openEditModal(supplier: Supplier) {
    // The list endpoint doesn't include full linked-item detail (only
    // `totalItems`), so fetch once before opening in edit mode — same
    // reasoning as Category List's own edit flow needing fresh data.
    try {
      const detail = await fetchSupplierById(supplier.id);
      setEditingSupplier(supplier);
      setEditingLinkedItems(detail.items);
      setModalOpen(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to load supplier details.");
    }
  }

  async function handleDelete(supplier: Supplier) {
    if (!confirm(`Delete "${supplier.supplierName}"? This can't be undone.`)) return;
    try {
      await deleteSupplier(supplier.id);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete supplier.");
    }
  }

  async function handleExportExcel() {
    const all = await fetchAllSuppliers(search, filters);
    exportToExcel(
      "suppliers",
      "Suppliers",
      EXPORT_COLUMNS,
      all.map((s) => ({
        ...s,
        totalItems: `${s.totalItems} Items`,
        contactPerson: s.contactPerson || "—",
        phone: s.phone || "—",
      }))
    );
  }

  async function handleExportPdf() {
    const all = await fetchAllSuppliers(search, filters);
    exportToPdf(
      "suppliers",
      "Suppliers",
      EXPORT_COLUMNS,
      all.map((s) => ({
        ...s,
        totalItems: `${s.totalItems} Items`,
        contactPerson: s.contactPerson || "—",
        phone: s.phone || "—",
      }))
    );
  }

  return (
    <>

      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar
            breadcrumb={
              <>
                Main <span className="mx-1">›</span> Master Data
              </>
            }
            search={
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-parang-outline bg-white min-w-0 flex-1 sm:flex-none sm:w-64">
                <Search className="w-4 h-4 text-parang-subtle shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search..."
                  className="w-full text-sm outline-none bg-transparent"
                />
              </div>
            }
            filter={
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFilterPanelOpen((v) => !v)}
                  className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Filter
                  {countActiveFilters(filters) > 0 && (
                    <span className="w-5 h-5 flex items-center justify-center rounded-full bg-accent-primary text-white text-[10px] font-bold">
                      {countActiveFilters(filters)}
                    </span>
                  )}
                </button>
                {filterPanelOpen && (
                  <SupplierFilters
                    options={filterOptions}
                    initialFilters={filters}
                    onApply={applyFilters}
                    onReset={resetFilters}
                    onClose={() => setFilterPanelOpen(false)}
                  />
                )}
              </div>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Suppliers</h1>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-status-error text-white text-sm font-medium hover:bg-red-800"
              >
                <RotateCcw className="w-4 h-4" />
                Reset
              </button>
              <SupplierToolbar
                onExportExcel={handleExportExcel}
                onExportPdf={handleExportPdf}
                onNewSupplier={() => {
                  setEditingSupplier(null);
                  setEditingLinkedItems([]);
                  setModalOpen(true);
                }}
              />
            </div>
          </div>

          {/* Divider — separates the header/action area from the table. */}
        </PageHeader>

        {loading && suppliers.length === 0 ? (
          <p className="text-sm text-parang-subtle">Loading suppliers...</p>
        ) : suppliers.length === 0 ? (
          <p className="text-sm text-parang-subtle">No suppliers found.</p>
        ) : (
          <SupplierTable
            suppliers={suppliers}
            onRowClick={(s) => setViewingId(s.id)}
            onEdit={openEditModal}
            onDelete={handleDelete}
          />
        )}

        <Pagination page={page} totalPages={totalPages} onPage={setPage} />
      </main>

      {viewingId && (
        <SupplierDetailsModal
          supplierId={viewingId}
          onClose={() => setViewingId(null)}
          onEditNotes={async () => {
            const supplier = suppliers.find((s) => s.id === viewingId);
            if (supplier) {
              await openEditModal(supplier);
            }
            setViewingId(null);
          }}
          onViewInStockList={() => onNavigateTab("stock-list")}
        />
      )}

      {modalOpen && (
        <NewSupplierModal
          supplier={editingSupplier ?? undefined}
          initialLinkedItems={editingLinkedItems}
          onClose={() => setModalOpen(false)}
          onSaved={load}
        />
      )}

      {resetModalOpen && (
        <ResetConfirmModal
          title="Reset Suppliers"
          confirmationPhrase="confirm reset suppliers"
          warningText="This permanently deletes every supplier record. Linked Stock List items are kept — they just lose their supplier link. This can't be undone."
          onConfirm={resetSuppliersData}
          onClose={() => setResetModalOpen(false)}
          onReset={load}
        />
      )}
    </>
  );
}

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-end mt-8 pt-6 border-t border-parang-divider">
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page === 1}
          className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {Array.from({ length: Math.min(totalPages, 3) }, (_, i) => i + 1).map((p) => (
          <button
            key={p}
            onClick={() => onPage(p)}
            className={`w-9 h-9 rounded-md text-sm font-medium font-mono ${
              p === page
                ? "bg-accent-primary text-white"
                : "border border-parang-outline bg-white text-parang-text hover:bg-gray-50"
            }`}
          >
            {p}
          </button>
        ))}
        {totalPages > 3 && <span className="px-1 text-parang-subtle">...</span>}
        <button
          onClick={() => onPage(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          className="p-2 rounded-md border border-parang-outline bg-white disabled:opacity-40"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
