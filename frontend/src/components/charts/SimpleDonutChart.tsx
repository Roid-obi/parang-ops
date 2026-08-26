import { CHART_PALETTE } from "./chartColors";

interface DonutSegment {
  label: string;
  value: number;
  percent: number;
}

interface SimpleDonutChartProps {
  segments: DonutSegment[];
  formatValue?: (value: number) => string;
  size?: number;
}

export default function SimpleDonutChart({
  segments,
  formatValue = (v) => v.toLocaleString("id-ID"),
  size = 180,
}: SimpleDonutChartProps) {
  const radius = 70;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);

  let cumulative = 0;

  return (
    <div className="flex items-center gap-6">
      <svg width={size} height={size} viewBox="0 0 200 200" className="shrink-0">
        <g transform="rotate(-90 100 100)">
          {total <= 0 ? (
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke="#E5E7EB"
              strokeWidth={strokeWidth}
            />
          ) : (
            segments.map((s, i) => {
              const value = Math.max(s.value, 0);
              const fraction = value / total;
              const dash = fraction * circumference;
              const offset = cumulative;
              cumulative += dash;
              return (
                <circle
                  key={i}
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  stroke={CHART_PALETTE[i % CHART_PALETTE.length]}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                >
                  <title>
                    {s.label}: {formatValue(s.value)} ({s.percent}%)
                  </title>
                </circle>
              );
            })
          )}
        </g>
      </svg>
      <div className="flex-1 space-y-2.5 min-w-0">
        {segments.map((s, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 text-parang-text min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] }}
              />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="text-parang-subtle font-mono whitespace-nowrap shrink-0">
              {formatValue(s.value)} · {s.percent}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
