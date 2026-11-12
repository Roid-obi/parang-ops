import { AlertTriangle, X } from "lucide-react";
import { SalesImportRow } from "../types/salesImport";
import CapsuleBadge from "./CapsuleBadge";

function formatRupiah(value: number) {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

interface SalesRowDetailModalProps {
  row: SalesImportRow;
  /** The period the row was imported under, shown as context. */
  periodLabel: string;
  onClose: () => void;
  /** Opens the product-linking flow for an unmatched row. */
  onMapProduct: (row: SalesImportRow) => void;
}

/**
 * Sales Log's row-click detail view — everything the Product Sales
 * table has for one product, including the columns the table can't
 * spare the width for (Refund HPP, the file's own category/outlet/
 * department, the imported name behind a matched row).
 *
 * Read-only by design: an imported row is a snapshot of what Majoo
 * reported and is never edited here. The one action offered is linking
 * an unmatched product name, because that is what makes the row's HPP and Gross
 * Profit real — and it's the same handler the table's badge already
 * uses, not a second path.
 */
export default function SalesRowDetailModal({
  row,
  periodLabel,
  onClose,
  onMapProduct,
}: SalesRowDetailModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4 animate-fade-in">
      <div className="max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] w-full max-w-2xl animate-scale-in overflow-y-auto rounded-lg bg-white shadow-xl">
        {/* Header */}
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-parang-divider bg-white px-4 sm:px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-parang-text">{row.productName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <CapsuleBadge
              text={row.productMatched ? "Matched Product" : "Unmatched Product"}
              tone={row.productMatched ? "success" : "warning"}
              icon={row.productMatched ? undefined : <AlertTriangle className="h-3 w-3" />}
            />
            <span className="text-xs text-parang-subtle">{periodLabel}</span>
          </div>

          {/* An unmatched row's HPP and Gross Profit are not real numbers
              yet, so this says so instead of letting them read as fact. */}
          {!row.productMatched && (
            <div className="mb-6 rounded-lg bg-status-lowBg/50 px-4 py-3">
              <p className="text-sm text-parang-text">
                No product in Product Master is named "{row.importedProductName}", so its HPP
                resolves to 0 and Gross Profit is just its sales. Link it to a product and every
                row with this name — past and future — resolves at once.
              </p>
              <button
                type="button"
                onClick={() => onMapProduct(row)}
                className="mt-3 rounded-md bg-accent-primary px-4 py-2 text-sm font-medium text-white hover:bg-accent-primaryDeep"
              >
                Link to product
              </button>
            </div>
          )}

          <Section title="Sales">
            <Detail label="Quantity Sold" value={`${row.quantitySold.toLocaleString("id-ID")} pcs`} mono />
            <Detail label="Share of Units Sold" value={formatPercent(row.quantitySoldPercent)} mono />
            <Detail label="Sales" value={formatRupiah(row.salesRp)} mono />
            <Detail label="Share of Sales" value={formatPercent(row.salesPercent)} mono />
          </Section>

          <Section title="Cost & Profit">
            <Detail
              label="HPP"
              value={row.hppMatched ? formatRupiah(row.hpp) : "—"}
              hint={
                row.hppMatched
                  ? "From this product's current recipe cost"
                  : "No matching product — the file's own HPP is deliberately not used"
              }
              mono
            />
            <Detail label="Refund HPP" value={formatRupiah(row.hppRefund)} mono />
            <Detail label="Gross Profit" value={formatRupiah(row.grossProfitRp)} mono />
            <Detail
              label="Margin"
              value={row.salesRp > 0 ? formatPercent(row.grossProfitRp / row.salesRp) : "—"}
              mono
            />
          </Section>

          <Section title="Refunds">
            <Detail label="Refund Qty" value={`${row.refundQty.toLocaleString("id-ID")} pcs`} mono />
            <Detail label="Refund Value" value={formatRupiah(row.refundRp)} mono />
          </Section>

          <Section title="Product & Import Data" last>
            <Detail label="Category" value={row.productCategory ?? "—"} hint="From Product Master" />
            <Detail label="Category in File" value={row.category ?? "—"} hint="As Majoo reported it" />
            <Detail label="Name in File" value={row.importedProductName} />
            <Detail label="Product Type" value={row.productType ?? "—"} />
            <Detail label="Outlet" value={row.outlet ?? "—"} />
            <Detail label="Department" value={row.department ?? "—"} />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  children,
  last = false,
}: {
  title: string;
  children: React.ReactNode;
  last?: boolean;
}) {
  return (
    <div className={last ? "" : "mb-6 border-b border-parang-divider pb-6"}>
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-parang-subtle">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4">{children}</div>
    </div>
  );
}

function Detail({
  label,
  value,
  hint,
  mono = false,
}: {
  label: string;
  value: string;
  hint?: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-parang-subtle">{label}</p>
      <p
        className={`mt-0.5 break-words font-semibold text-parang-text ${mono ? "font-mono" : ""}`}
        title={value}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-parang-subtle">{hint}</p>}
    </div>
  );
}
