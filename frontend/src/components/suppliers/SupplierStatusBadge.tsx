import { SupplierStatus } from "../../types/supplier";

/** Same visual language as Category List's CategoryStatusPill (green
 * pill for Active, gray for Inactive) — kept as its own component
 * here per the spec's requested `components/suppliers/` structure
 * rather than importing across feature folders. */
export default function SupplierStatusBadge({ status }: { status: SupplierStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full uppercase ${
        status === "ACTIVE" ? "bg-status-instockBg text-status-instock" : "bg-gray-100 text-parang-subtle"
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === "ACTIVE" ? "bg-status-instock" : "bg-parang-subtle"
        }`}
      />
      {status === "ACTIVE" ? "Active" : "Inactive"}
    </span>
  );
}
