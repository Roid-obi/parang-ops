import { ArrowUpRight, ArrowDownRight } from "lucide-react";

interface MetricCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  /** Percent change vs. the equivalent previous period. Omit for cards
   * without a delta (COGS Ratio shows a status instead). */
  deltaPercent?: number;
  /** Secondary line under the delta, e.g. "from yesterday". */
  deltaCaption?: string;
  /** Shown instead of a delta, e.g. COGS Ratio's "Status: HEALTHY". */
  statusLabel?: string;
  statusTone?: "healthy" | "warning" | "critical";
  active: boolean;
  onClick: () => void;
}

const STATUS_STYLES: Record<NonNullable<MetricCardProps["statusTone"]>, string> = {
  healthy: "text-status-instock",
  warning: "text-amber-600",
  critical: "text-status-low",
};

export default function MetricCard({
  icon,
  label,
  value,
  deltaPercent,
  deltaCaption,
  statusLabel,
  statusTone = "healthy",
  active,
  onClick,
}: MetricCardProps) {
  const isPositive = (deltaPercent ?? 0) >= 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left bg-white rounded-lg border shadow-sm p-4 transition-colors ${
        active
          ? "border-accent-primary ring-1 ring-accent-primary"
          : "border-parang-outline/30 hover:border-parang-outline"
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">
          {label}
        </p>
        <span className="w-7 h-7 rounded-full bg-info-container flex items-center justify-center text-parang-text shrink-0">
          {icon}
        </span>
      </div>

      <p className="text-2xl font-bold text-parang-text mb-2">{value}</p>

      {statusLabel ? (
        <p className="text-sm">
          Status:{" "}
          <span className={`font-semibold ${STATUS_STYLES[statusTone]}`}>{statusLabel}</span>
        </p>
      ) : (
        deltaPercent !== undefined && (
          <div className="flex items-center gap-1.5 text-sm">
            <span
              className={`flex items-center gap-0.5 font-semibold ${
                isPositive ? "text-status-instock" : "text-status-low"
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {Math.abs(deltaPercent)}%
            </span>
            {deltaCaption && <span className="text-parang-subtle">{deltaCaption}</span>}
          </div>
        )
      )}
    </button>
  );
}
