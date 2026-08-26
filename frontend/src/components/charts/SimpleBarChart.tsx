import { CHART_PALETTE } from "./chartColors";

interface Bar {
  label: string;
  value: number;
  percent?: number;
}

interface SimpleBarChartProps {
  bars: Bar[];
  formatValue?: (value: number) => string;
  height?: number;
}

/** A hand-rolled vertical bar chart, no charting library dependency —
 * plain flex/div bars sized proportionally to the tallest value. */
export default function SimpleBarChart({
  bars,
  formatValue = (v) => String(v),
  height = 240,
}: SimpleBarChartProps) {
  const maxValue = Math.max(...bars.map((b) => b.value), 1);
  const plotHeight = height - 64;

  return (
    <div className="flex items-end justify-around gap-6 px-4" style={{ height }}>
      {bars.map((b, i) => {
        const barHeight = Math.max((b.value / maxValue) * plotHeight, 4);
        return (
          <div key={i} className="flex-1 flex flex-col items-center justify-end h-full max-w-[140px]">
            <span className="text-sm font-semibold text-parang-text mb-1">
              {formatValue(b.value)}
            </span>
            <div
              className="w-full max-w-[64px] rounded-t-md transition-all"
              style={{
                height: barHeight,
                backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length],
              }}
            />
            <span className="text-xs text-parang-subtle mt-2 text-center leading-tight">
              {b.label}
            </span>
            {b.percent !== undefined && (
              <span className="text-[11px] text-parang-subtle">{b.percent}%</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
