import { ReactNode } from "react";
import { TrendingUp, TrendingDown } from "lucide-react";

interface KPICardProps {
  icon: ReactNode;
  label: string;
  labelColorClassName?: string;
  value: string;
  delta?: { percent: number };
  badge?: { text: string; tone: "warning" | "success" | "danger" };
  footer?: ReactNode;
}

const BADGE_TONE_CLASSES: Record<"warning" | "success" | "danger", string> = {
  warning: "bg-amber-50 text-amber-700",
  success: "bg-emerald-50 text-emerald-700",
  danger: "bg-red-50 text-red-700",
};

/**
 * The Dashboard's summary card — one KPI, an optional delta vs. the
 * previous equivalent period, and either a status badge (Stock
 * Alerts, Today's Prep) or a delta arrow (Revenue, Orders), never
 * both. Built as a shared component per the design spec's own
 * instruction — the same card extends to the other pages' own
 * dashboards later, not a one-off for this page.
 */
export default function KPICard({
  icon,
  label,
  labelColorClassName = "text-parang-subtle",
  value,
  delta,
  badge,
  footer,
}: KPICardProps) {
  return (
    <div className="bg-white rounded-lg border border-parang-outline/20 shadow-sm p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className={labelColorClassName}>{icon}</span>
        <p className={`text-[11px] font-semibold uppercase tracking-wider ${labelColorClassName}`}>
          {label}
        </p>
      </div>

      <p className="text-[22px] font-semibold text-parang-text mb-3">{value}</p>

      {delta && (
        <span
          className={`inline-flex items-center gap-1 text-sm font-semibold ${
            delta.percent >= 0 ? "text-emerald-600" : "text-red-600"
          }`}
        >
          {delta.percent >= 0 ? (
            <TrendingUp className="w-3.5 h-3.5" />
          ) : (
            <TrendingDown className="w-3.5 h-3.5" />
          )}
          {delta.percent >= 0 ? "+" : ""}
          {delta.percent}%
        </span>
      )}

      {(badge || footer) && (
        <div className="flex items-center justify-between gap-2">
          {badge && (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold tracking-wide px-3 py-1.5 rounded-full ${BADGE_TONE_CLASSES[badge.tone]}`}
            >
              {badge.text}
            </span>
          )}
          {footer}
        </div>
      )}
    </div>
  );
}
