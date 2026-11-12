import { useEffect, useState } from "react";
import { X, AlertTriangle, ArrowRight } from "lucide-react";
import { Menu } from "../types/menu";
import { SalesImportRow } from "../types/salesImport";
import { fetchMenus } from "../api/menus";
import { mapNameToProduct } from "../api/salesImports";
import Combobox from "./Combobox";
import useLockBodyScroll from "./useLockBodyScroll";

interface MapProductModalProps {
  row: SalesImportRow;
  onClose: () => void;
  /** Fires after a successful link so the period reloads. */
  onMapped: () => void;
}

/**
 * Links an unmatched Majoo product name to an existing product.
 *
 * Products are tracked by NAME, and the owner keeps names identical in
 * Majoo and Parang Ops — so linking means renaming the chosen product
 * to Majoo's name. That fixes every row carrying this name at once,
 * across every imported period.
 *
 * Creating a brand-new product is deliberately NOT done here: products
 * are owned by Product Master, so this points there instead. Create it
 * with the same name as in Majoo and these rows match on the next load.
 */
export default function MapProductModal({ row, onClose, onMapped }: MapProductModalProps) {
  useLockBodyScroll();
  const [products, setProducts] = useState<Menu[]>([]);
  const [menuId, setMenuId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMenus("", 1, 1000)
      .then((data) => setProducts(data.items))
      .catch(() => setError("Failed to load products."));
  }, []);

  const selected = products.find((p) => p.id === menuId);
  const majooName = row.importedProductName;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!menuId) {
      setError("Pick the product this name belongs to.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await mapNameToProduct(majooName, menuId);
      onMapped();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to link product.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Link Unmatched Product</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
          <p className="flex items-start gap-2 text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              No product in Product Master has this name, so the row has no product, category or
              HPP behind it.
            </span>
          </p>

          <div className="rounded-lg border border-parang-outline/40 px-4 py-3 space-y-2">
            <Detail label="Product name in Majoo" value={majooName} />
            <Detail
              label="Sold this period"
              value={`${row.quantitySold.toLocaleString("id-ID")} pcs`}
              mono
            />
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Link to product<span className="text-status-low"> *</span>
            </span>
            <Combobox
              options={products.map((p) => ({
                value: p.id,
                label: p.menuName,
              }))}
              value={menuId}
              onChange={setMenuId}
              placeholder="Search products…"
              emptyMessage="No product matches"
            />
          </label>

          {selected && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              <span>Product will be renamed:</span>
              <span className="font-medium">{selected.menuName}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">{majooName}</span>
              <span>— so it matches Majoo in every period.</span>
            </p>
          )}

          <p className="text-xs text-parang-subtle">
            Need a product that doesn't exist yet? Create it under Master Data › Products with
            exactly this name — these rows will match on their own.
          </p>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-parang-divider">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !menuId}
              className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
            >
              {submitting ? "Linking..." : "Link Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-xs text-parang-subtle">{label}</span>
      <span className={`text-sm text-parang-text ${mono ? "font-mono" : "font-medium"}`}>
        {value}
      </span>
    </div>
  );
}
