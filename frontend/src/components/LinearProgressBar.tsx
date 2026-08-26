interface LinearProgressBarProps {
  label: string;
  percent: number; // 0-100
  valueLabel: string;
  color?: string;
}

/** Health-app-style metric bar — the Dashboard's Average Menu Margin
 * and Yield Ratio rows, meant to extend to other percent metrics on
 * later pages. */
export default function LinearProgressBar({
  label,
  percent,
  valueLabel,
  color = "#2563EB",
}: LinearProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-sm text-parang-subtle">{label}</span>
        <span className="text-sm font-semibold" style={{ color }}>
          {valueLabel}
        </span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${clamped}%`, backgroundColor: color, transition: "width 0.4s ease" }}
        />
      </div>
    </div>
  );
}
