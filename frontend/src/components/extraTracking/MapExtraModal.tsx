import { useEffect, useState } from "react";
import { X, AlertTriangle, ArrowRight } from "lucide-react";
import { Menu } from "../../types/menu";
import { ExtraSalesRow } from "../../types/extraSales";
import { fetchMenus } from "../../api/menus";
import { mapExtraOption, unmapExtraOption } from "../../api/extraSales";
import Combobox from "../Combobox";
import useLockBodyScroll from "../useLockBodyScroll";

interface MapExtraModalProps {
  row: ExtraSalesRow;
  onClose: () => void;
  /** Fires after a successful (un)mapping so the period reloads. */
  onMapped: () => void;
}

/**
 * Links a Sub Ekstra option (e.g. Beans › Seasonal) to the Product whose
 * recipe is one serving of it (e.g. "Beans Seasonal" = 18 g Kirana
 * Blend). The link is stored per (Ekstra, Sub Ekstra) pair, so it
 * applies to every imported period at once — same idea as MapProductModal.
 *
 * Products in the "Additional" category are listed first, since that's
 * where these option recipes live; any product can still be picked.
 */
export default function MapExtraModal({ row, onClose, onMapped }: MapExtraModalProps) {
  useLockBodyScroll();
  const [products, setProducts] = useState<Menu[]>([]);
  const [menuId, setMenuId] = useState(row.productId ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMenus("", 1, 1000)
      .then((data) => {
        const isAdditional = (m: Menu) => (m.productCategoryName ?? "").toLowerCase() === "additional";
        setProducts(
          [...data.items].sort(
            (a, b) => Number(isAdditional(b)) - Number(isAdditional(a)) || a.menuName.localeCompare(b.menuName)
          )
        );
      })
      .catch(() => setError("Failed to load products."));
  }, []);

  const selected = products.find((p) => p.id === menuId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!menuId) {
      setError("Pick the product whose recipe is one serving of this option.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await mapExtraOption(row.extraName, row.subExtraName, menuId);
      onMapped();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to map this option.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnmap() {
    setSubmitting(true);
    setError(null);
    try {
      await unmapExtraOption(row.extraName, row.subExtraName);
      onMapped();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to unmap this option.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {row.mapped ? "Change Ekstra Recipe" : "Map Ekstra Option"}
          </h2>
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
          {!row.mapped && (
            <p className="flex items-start gap-2 text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                This option has no recipe behind it yet, so its ingredient usage and HPP aren't
                counted.
              </span>
            </p>
          )}

          <div className="rounded-lg border border-parang-outline/40 px-4 py-3 space-y-2">
            <Detail label="Ekstra (group)" value={row.extraName} />
            <Detail label="Sub Ekstra (option)" value={row.subExtraName} />
            <Detail label="Picked this period" value={`${row.quantity.toLocaleString("id-ID")}×`} mono />
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Recipe product<span className="text-status-low"> *</span>
            </span>
            <Combobox
              options={products.map((p) => ({
                value: p.id,
                label: p.menuName,
                meta: p.productCategoryName ?? "no category",
              }))}
              value={menuId}
              onChange={setMenuId}
              placeholder="Search products…"
              emptyMessage="No product matches"
            />
          </label>

          {menuId && (
            <p className="flex items-center gap-2 text-xs text-parang-subtle bg-info-container rounded-md px-3 py-2">
              <span className="font-medium">
                {row.extraName} › {row.subExtraName}
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">{selected?.menuName}</span>
              <span>— applies to every period.</span>
            </p>
          )}

          <p className="text-xs text-parang-subtle">
            Need a recipe that doesn't exist yet? Create it under Master Data › Products in the
            "Additional" category (e.g. "Beans Seasonal" with 18 g of the seasonal beans), then map it
            here.
          </p>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex items-center gap-3 pt-2 border-t border-parang-divider">
            {row.mapped && (
              <button
                type="button"
                onClick={handleUnmap}
                disabled={submitting}
                className="px-4 py-2 rounded-md border border-parang-outline text-status-error text-sm font-medium hover:bg-status-lowBg disabled:opacity-50"
              >
                Unmap
              </button>
            )}
            <div className="ml-auto flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !menuId || menuId === row.productId}
                className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
              >
                {submitting ? "Saving..." : "Map Option"}
              </button>
            </div>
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
      <span className={`text-sm text-parang-text ${mono ? "font-mono" : "font-medium"}`}>{value}</span>
    </div>
  );
}
