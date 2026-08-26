interface PixelBar {
  label: string;
  value: number;
}

interface PixelBarChartProps {
  bars: PixelBar[];
  formatValue?: (value: number) => string;
  /** Short axis-tick formatter, e.g. "60k" instead of "Rp 60,000" —
   * defaults to formatValue if not given. */
  formatAxisTick?: (value: number) => string;
  height?: number;
}

/** Rounds up to a "nice" number (1/2/5/10 × a power of 10) so the
 * y-axis reads like "60k, 50k, 40k..." instead of an awkward exact
 * max — the same trick most charting libraries use for axis scales. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;
  return niceNormalized * magnitude;
}

/**
 * A dot-matrix / "pixel display" bar chart — each bar is drawn as a
 * column of small squares rather than a solid rectangle, with the
 * unfilled squares staying visible as a faint background grid across
 * the whole chart (not just blank space). Matches the reference
 * design's "Sales Trend" panel. Includes a labeled y-axis with light
 * horizontal gridlines, which this chart's predecessors didn't have.
 */
export default function PixelBarChart({
  bars,
  formatValue = (v) => v.toLocaleString("id-ID"),
  formatAxisTick,
  height = 280,
}: PixelBarChartProps) {
  const axisTick = formatAxisTick ?? formatValue;

  const width = 900;
  const paddingLeft = 46;
  const paddingRight = 8;
  const paddingTop = 12;
  const paddingBottom = 28;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const maxValue = niceMax(Math.max(...bars.map((b) => b.value), 1));
  const tickCount = 6;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => (maxValue / tickCount) * i);

  const rows = 16; // vertical "pixel" resolution of each bar
  const dotGap = 3;
  const dotSize = Math.max(
    2,
    Math.min(
      (chartHeight - (rows - 1) * dotGap) / rows,
      bars.length > 0 ? (chartWidth / bars.length) * 0.5 - dotGap : 8
    )
  );
  const rowStep = dotSize + dotGap;
  const colWidth = bars.length > 0 ? chartWidth / bars.length : chartWidth;

  // Show at most ~10 x-axis labels so long series (30 daily buckets)
  // don't crowd the axis.
  const labelStride = Math.max(1, Math.ceil(bars.length / 10));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
    >
      {/* Y-axis gridlines + labels */}
      {ticks.map((tick, i) => {
        const y = paddingTop + chartHeight - (tick / maxValue) * chartHeight;
        return (
          <g key={i}>
            <line
              x1={paddingLeft}
              y1={y}
              x2={width - paddingRight}
              y2={y}
              stroke="#F1F2F4"
              strokeWidth={1}
            />
            <text x={paddingLeft - 8} y={y + 3} fontSize="10" textAnchor="end" fill="#9AA1AC">
              {axisTick(tick)}
            </text>
          </g>
        );
      })}

      {/* Pixel-dot bars */}
      {bars.map((b, colIndex) => {
        const litRows =
          b.value > 0 ? Math.max(1, Math.round((b.value / maxValue) * rows)) : 0;
        const colCenterX = paddingLeft + colIndex * colWidth + colWidth / 2;

        return (
          <g key={colIndex}>
            {Array.from({ length: rows }, (_, rowFromTop) => {
              const rowFromBottom = rows - rowFromTop;
              const lit = rowFromBottom <= litRows;
              const y = paddingTop + chartHeight - rowFromBottom * rowStep;
              return (
                <rect
                  key={rowFromTop}
                  x={colCenterX - dotSize / 2}
                  y={y}
                  width={dotSize}
                  height={dotSize}
                  rx={1}
                  fill={lit ? "#151C27" : "#E9EAEC"}
                />
              );
            })}
            {/* Invisible full-height hit target with a native tooltip —
                dependency-free hover, same trick as the previous charts. */}
            <rect
              x={paddingLeft + colIndex * colWidth}
              y={paddingTop}
              width={colWidth}
              height={chartHeight}
              fill="transparent"
            >
              <title>
                {b.label}: {formatValue(b.value)}
              </title>
            </rect>

            {(colIndex % labelStride === 0 || colIndex === bars.length - 1) && (
              <text
                x={colCenterX}
                y={height - 8}
                fontSize="11"
                textAnchor="middle"
                fill="#6B7280"
              >
                {b.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
