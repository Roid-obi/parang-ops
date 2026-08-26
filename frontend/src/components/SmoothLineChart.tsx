import { useState } from "react";

interface SmoothLineChartProps {
  points: { label: string; value: number }[];
  formatValue?: (value: number) => string;
  formatAxisTick?: (value: number) => string;
  height?: number;
  color?: string;
  /** Index to highlight by default (e.g. "today"/"now") — still
   * overridden by hovering any other point. */
  highlightIndex?: number;
}

function defaultFormat(v: number) {
  return v.toLocaleString("id-ID");
}

/** Builds a smooth cubic-bezier path through `points` (Catmull-Rom →
 * Bezier conversion) — the iOS Stocks/Health app look the reference
 * design calls for, distinct from the straight-segment polyline used
 * elsewhere in this app (SimpleAreaChart). Data is unrelated to the
 * visual style — see dashboardController's own reuse of
 * buildOverallSalesSeries for that. */
function smoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length < 2) return coords.length === 1 ? `M ${coords[0].x} ${coords[0].y}` : "";
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i - 1] ?? coords[i];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  const niceNormalized = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return niceNormalized * magnitude;
}

export default function SmoothLineChart({
  points,
  formatValue = defaultFormat,
  formatAxisTick = defaultFormat,
  height = 280,
  color = "#2563EB",
  highlightIndex,
}: SmoothLineChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const activeIndex = hoverIndex ?? highlightIndex ?? null;

  const width = 900;
  const paddingLeft = 44;
  const paddingRight = 12;
  const paddingTop = 40;
  const paddingBottom = 28;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const maxValue = niceMax(Math.max(...points.map((p) => p.value), 1));
  const tickCount = 3;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => (maxValue / tickCount) * i);
  const stepX = points.length > 1 ? chartWidth / (points.length - 1) : 0;

  const coords = points.map((p, i) => ({
    x: paddingLeft + i * stepX,
    y: paddingTop + chartHeight - (p.value / maxValue) * chartHeight,
    ...p,
  }));

  const linePath = smoothPath(coords);
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${paddingTop + chartHeight} L ${coords[0].x} ${paddingTop + chartHeight} Z`
      : "";

  const labelStride = Math.max(1, Math.ceil(points.length / 10));
  const active = activeIndex !== null ? coords[activeIndex] : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
      onMouseLeave={() => setHoverIndex(null)}
    >
      <defs>
        <linearGradient id="dashAreaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>

      {ticks.map((tick, i) => {
        const y = paddingTop + chartHeight - (tick / maxValue) * chartHeight;
        return (
          <g key={i}>
            <line x1={paddingLeft} y1={y} x2={width - paddingRight} y2={y} stroke="#F1F2F4" strokeWidth={1} />
            <text x={paddingLeft - 8} y={y + 3} fontSize="11" textAnchor="end" fill="#9AA1AC">
              {formatAxisTick(tick)}
            </text>
          </g>
        );
      })}

      {active && (
        <rect
          x={active.x - stepX / 2}
          y={paddingTop}
          width={stepX}
          height={chartHeight}
          fill={color}
          opacity={0.06}
        />
      )}

      {areaPath && <path d={areaPath} fill="url(#dashAreaFill)" />}
      {linePath && <path d={linePath} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />}

      {active && (
        <>
          <circle cx={active.x} cy={active.y} r={5} fill="white" stroke={color} strokeWidth={3} />
          <g transform={`translate(${Math.min(Math.max(active.x - 55, 0), width - 110)}, ${Math.max(active.y - 46, 4)})`}>
            <rect width="110" height="34" rx="8" fill="#151C27" />
            <text x="55" y="14" fontSize="11" fontWeight="600" textAnchor="middle" fill="white">
              {active.label}
            </text>
            <text x="55" y="27" fontSize="11" textAnchor="middle" fill="#B8BEC9">
              {formatValue(active.value)}
            </text>
          </g>
        </>
      )}

      {coords.map((c, i) => (
        <rect
          key={`hit-${i}`}
          x={paddingLeft + i * stepX - stepX / 2}
          y={paddingTop}
          width={stepX}
          height={chartHeight}
          fill="transparent"
          onMouseEnter={() => setHoverIndex(i)}
        />
      ))}

      {coords.map((c, i) =>
        i % labelStride === 0 || i === coords.length - 1 ? (
          activeIndex === i ? (
            <g key={`lbl-${i}`}>
              <rect x={c.x - 20} y={height - 22} width="40" height="18" rx="9" fill="#DBEAFE" />
              <text x={c.x} y={height - 9} fontSize="11" fontWeight="700" textAnchor="middle" fill={color}>
                {c.label}
              </text>
            </g>
          ) : (
            <text key={`lbl-${i}`} x={c.x} y={height - 9} fontSize="11" textAnchor="middle" fill="#9AA1AC">
              {c.label}
            </text>
          )
        ) : null
      )}
    </svg>
  );
}
