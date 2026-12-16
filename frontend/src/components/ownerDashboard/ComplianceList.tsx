import { ComplianceCheck, ComplianceStatus } from "../../types/ownerDashboard";
import CapsuleBadge from "../CapsuleBadge";

const STATUS_BADGES = {
  SESUAI: { text: "SESUAI", tone: "success" },
  PERLU_CEK: { text: "PERLU CEK", tone: "warning" },
  TERLAMBAT: { text: "TERLAMBAT", tone: "danger" },
  BELUM: { text: "BELUM", tone: "danger" },
} as const satisfies Record<ComplianceStatus, { text: string; tone: string }>;

interface ComplianceListProps {
  checks: ComplianceCheck[];
  purchasesByStaff: { name: string; count: number }[];
}

export default function ComplianceList({ checks, purchasesByStaff }: ComplianceListProps) {
  return (
    <ul className="divide-y divide-parang-divider">
      {checks.map((check) => (
        <li key={check.key} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-parang-text">{check.label}</p>
            <p className="text-xs text-parang-subtle">{check.detail}</p>
          </div>
          {check.status && <CapsuleBadge {...STATUS_BADGES[check.status]} />}
        </li>
      ))}
      <li className="py-3">
        <p className="text-sm font-medium text-parang-text">Pencatatan pembelian per staf</p>
        {purchasesByStaff.length === 0 ? (
          <p className="text-xs text-parang-subtle">Tidak ada pembelian di bulan ini</p>
        ) : (
          <ul className="mt-1">
            {purchasesByStaff.map((staff) => (
              <li key={staff.name} className="flex justify-between gap-4 py-0.5 text-sm">
                <span className="text-parang-subtle">{staff.name}</span>
                <span className="font-mono text-parang-text">{staff.count} transaksi</span>
              </li>
            ))}
          </ul>
        )}
      </li>
    </ul>
  );
}
