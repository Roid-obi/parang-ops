import { ReactNode } from "react";

interface ChartCardProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

/** A titled card shell for a chart or a metrics panel — shared across
 * the Dashboard's Sales Trend and Commercial Performance cards, and
 * meant to extend to the other pages' own chart cards later. */
export default function ChartCard({ title, subtitle, headerRight, children }: ChartCardProps) {
  return (
    <div className="bg-white rounded-lg border border-parang-outline/20 shadow-sm p-4">
      <div className="flex items-start justify-between mb-5">
        <div>
          <h2 className="text-[15px] font-semibold text-parang-text">{title}</h2>
          {subtitle && <p className="text-sm text-parang-subtle mt-0.5">{subtitle}</p>}
        </div>
        {headerRight}
      </div>
      {children}
    </div>
  );
}
