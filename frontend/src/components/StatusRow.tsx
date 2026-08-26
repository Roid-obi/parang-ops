import { ReactNode } from "react";

interface StatusRowProps {
  leading?: ReactNode;
  label: string;
  trailing: ReactNode;
  tintClassName?: string;
}

/** Grouped-table-style row with a tinted background — the Dashboard's
 * Inventory Status/Team Alerts/Clean-up Log list rows, meant to extend
 * to every other page's own alert/status lists. */
export default function StatusRow({ leading, label, trailing, tintClassName }: StatusRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg ${
        tintClassName ?? "bg-gray-50"
      }`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        {leading}
        <span className="text-sm font-medium text-parang-text truncate">{label}</span>
      </span>
      {trailing}
    </div>
  );
}
