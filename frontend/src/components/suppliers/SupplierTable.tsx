import { Pencil, Trash2 } from "lucide-react";
import { Supplier } from "../../types/supplier";
import SupplierStatusBadge from "./SupplierStatusBadge";

interface SupplierTableProps {
  suppliers: Supplier[];
  onRowClick: (supplier: Supplier) => void;
  onEdit: (supplier: Supplier) => void;
  onDelete: (supplier: Supplier) => void;
}

/**
 * Columns exactly as specified: Supplier Name, Total Items, Contact
 * Person, Phone, Status, Action. The whole row opens Supplier
 * Details on click; Edit/Delete stop propagation so they don't also
 * trigger that.
 */
export default function SupplierTable({ suppliers, onRowClick, onEdit, onDelete }: SupplierTableProps) {
  return (
    <div className="bg-white rounded-lg border border-parang-outline/30 overflow-hidden overflow-x-auto">
      <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[720px] lg:min-w-0">
        <thead>
          <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-parang-subtle">
            <th className="px-6 py-3 font-semibold">Supplier Name</th>
            <th className="px-6 py-3 font-semibold">Total Items</th>
            <th className="px-6 py-3 font-semibold">Contact Person</th>
            <th className="px-6 py-3 font-semibold">Phone</th>
            <th className="px-6 py-3 font-semibold">Status</th>
            <th className="px-6 py-3 font-semibold">Action</th>
          </tr>
        </thead>
        <tbody>
          {suppliers.map((supplier) => (
            <tr
              key={supplier.id}
              onClick={() => onRowClick(supplier)}
              className="border-t border-parang-divider hover:bg-gray-50 cursor-pointer"
            >
              <td className="px-6 py-4 font-semibold text-parang-text whitespace-nowrap">
                {supplier.supplierName}
              </td>
              <td className="px-6 py-4 text-parang-text whitespace-nowrap">
                {supplier.totalItems} Items
              </td>
              <td className="px-6 py-4 text-parang-subtle whitespace-nowrap">
                {supplier.contactPerson || "—"}
              </td>
              <td className="px-6 py-4 text-parang-subtle whitespace-nowrap">{supplier.phone || "—"}</td>
              <td className="px-6 py-4">
                <SupplierStatusBadge status={supplier.status} />
              </td>
              <td className="px-6 py-4">
                <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => onEdit(supplier)}
                    className="text-accent-primary hover:opacity-70"
                    aria-label={`Edit ${supplier.supplierName}`}
                    title="Edit"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDelete(supplier)}
                    className="text-status-error hover:opacity-70"
                    aria-label={`Delete ${supplier.supplierName}`}
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
