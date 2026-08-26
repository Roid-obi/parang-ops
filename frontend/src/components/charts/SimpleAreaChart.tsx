interface SimpleAreaChartProps {
  points: { label: string; value: number }[];
  formatValue?: (value: number) => string;
  height?: number;
}

/** A hand-rolled area chart — no charting library dependency, just
 * SVG. Draws a trend line + gradient fill under it, with a sparse set
 * of x-axis labels so long series (30 daily buckets, 24 hourly
 * buckets) don't crowd the axis. */
export default function SimpleAreaChart({
  points,
  formatValue = (v) => v.toLocaleString("id-ID"),
  height = 260,
}: SimpleAreaChartProps) {
  const width = 900;
  const paddingLeft = 8;
  const paddingRight = 8;
  const paddingTop = 16;
  const paddingBottom = 28;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const values = points.map((p) => p.value);
  const maxValue = Math.max(...values, 1);
  const stepX = points.length > 1 ? chartWidth / (points.length - 1) : 0;

  const coords = points.map((p, i) => {
    const x = paddingLeft + i * stepX;
    const y = paddingTop + chartHeight - (p.value / maxValue) * chartHeight;
    return { x, y, ...p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${
          paddingTop + chartHeight
        } L ${coords[0].x.toFixed(1)} ${paddingTop + chartHeight} Z`
      : "";

  // Show at most ~8 labels so the axis doesn't crowd on 24/30-point series.
  const labelStride = Math.max(1, Math.ceil(points.length / 8));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#151C27" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#151C27" stopOpacity="0" />
        </linearGradient>
      </defs>

      {areaPath && <path d={areaPath} fill="url(#areaFill)" />}
      {linePath && <path d={linePath} fill="none" stroke="#15803D" strokeWidth={2.5} />}

      {coords.map((c, i) =>
        i % labelStride === 0 || i === coords.length - 1 ? (
          <text key={i} x={c.x} y={height - 8} fontSize="11" textAnchor="middle" fill="#6B7280">
            {c.label}
          </text>
        ) : null
      )}

      {/* Invisible hover targets with native <title> tooltips — keeps
          this dependency-free while still surfacing exact values. */}
      {coords.map((c, i) => (
        <circle key={`pt-${i}`} cx={c.x} cy={c.y} r={10} fill="transparent">
          <title>
            {c.label}: {formatValue(c.value)}
          </title>
        </circle>
      ))}
    </svg>
  );
}
