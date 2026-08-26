import { Building2 } from "lucide-react";
import { SupplierDetail } from "../../types/supplier";

export default function SupplierInfoCard({ supplier }: { supplier: SupplierDetail }) {
  return (
    <div className="bg-accent-primary/5 rounded-lg border border-parang-outline/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Building2 className="w-4 h-4 text-accent-primary" />
        <span className="text-xs font-bold uppercase tracking-wide text-accent-primary">
          Supplier Information
        </span>
      </div>
      <p className="font-bold text-parang-text mb-3">{supplier.supplierName}</p>

      <p className="text-xs text-parang-subtle">Contact Person</p>
      <p className="text-sm font-semibold text-parang-text mb-2">
        {supplier.contactPerson || "—"}
      </p>

      <p className="text-xs text-parang-subtle">Phone</p>
      <p className="text-sm font-semibold text-parang-text">{supplier.phone || "—"}</p>
    </div>
  );
}
