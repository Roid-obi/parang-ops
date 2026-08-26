interface CircularProgressRingProps {
  percent: number; // 0-100
  size?: number;
  strokeWidth?: number;
  color?: string; // any valid CSS color
  trackColor?: string;
  centerValue: string;
  centerLabel: string;
}

/** iOS Activity-ring-style circular gauge — the Dashboard's Net
 * Margin display, and meant to extend to other percent-based metrics
 * on later pages (e.g. attendance ratio). */
export default function CircularProgressRing({
  percent,
  size = 180,
  strokeWidth = 16,
  color = "#2563EB",
  trackColor = "#E5EDFF",
  centerValue,
  centerLabel,
}: CircularProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.4s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold text-parang-text">{centerValue}</span>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-parang-subtle mt-1">
          {centerLabel}
        </span>
      </div>
    </div>
  );
}
