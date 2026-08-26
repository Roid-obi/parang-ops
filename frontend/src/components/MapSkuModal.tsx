import { useEffect, useState } from "react";
import { X, AlertTriangle, ArrowRight } from "lucide-react";
import { Menu } from "../types/menu";
import { SalesImportRow } from "../types/salesImport";
import { fetchMenus } from "../api/menus";
import { mapSkuToProduct } from "../api/salesImports";
import Combobox from "./Combobox";
import useLockBodyScroll from "./useLockBodyScroll";

interface MapSkuModalProps {
  row: SalesImportRow;
  onClose: () => void;
  /** Fires after a successful mapping so the period reloads. */
  onMapped: () => void;
}

/**
 * Maps an unmatched Majoo SKU onto an existing product.
 *
 * The mapping is stored on the PRODUCT (its `majooSku`), not on the
 * sales row — SKU is the link, so recording it where it belongs makes
 * every row carrying that SKU resolve at once, across every imported
 * period, instead of needing the same fix repeated row by row. It also
 * means a later rename or re-categorise of that product flows straight
 * through to the historical sales that reference it.
 *
 * Creating a brand-new product is deliberately NOT done here: products
 * are owned by Product Master, so this points there instead. Give the
 * new product this SKU and these rows match on the next load, with no
 * mapping step at all.
 */
export default function MapSkuModal({ row, onClose, onMapped }: MapSkuModalProps) {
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!menuId) {
      setError("Pick the product this SKU belongs to.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await mapSkuToProduct(row.sku, menuId);
      onMapped();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to map SKU.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">Map Unmatched SKU</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <p className="flex items-start gap-2 text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              This SKU isn't in Product Master, so the row has no product, category or HPP behind
              it.
            </span>
          </p>

          <div className="rounded-lg border border-parang-outline/40 px-4 py-3 space-y-2">
            <Detail label="SKU (from Majoo)" value={row.sku || "—"} mono />
            <Detail label="Product name in the file" value={row.importedProductName} />
            <Detail
              label="Sold this period"
              value={`${row.quantitySold.toLocaleString("id-ID")} pcs`}
              mono
            />
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Map to product<span className="text-status-low"> *</span>
            </span>
            <Combobox
              options={products.map((p) => ({
                value: p.id,
                label: p.menuName,
                meta: p.majooSku ? `current SKU: ${p.majooSku}` : "no SKU yet",
              }))}
              value={menuId}
              onChange={setMenuId}
              placeholder="Search products…"
              emptyMessage="No product matches"
            />
          </label>

          {selected?.majooSku && selected.majooSku !== row.sku && (
            <p className="text-xs text-status-low bg-status-lowBg rounded-md px-3 py-2">
              "{selected.menuName}" already carries SKU{" "}
              <span className="font-mono">{selected.majooSku}</span> — mapping will replace it, and
              any rows using the old SKU will become unmatched.
            </p>
          )}

          {menuId && (
            <p className="flex items-center gap-2 text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              <span className="font-mono">{row.sku}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">{selected?.menuName}</span>
              <span>— applies to every period, not just this one.</span>
            </p>
          )}

          <p className="text-xs text-parang-subtle">
            Need a product that doesn't exist yet? Create it under Master Data › Products with this
            SKU — these rows will match on their own, no mapping needed.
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
              {submitting ? "Mapping..." : "Map SKU"}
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
