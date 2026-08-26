interface Row {
  label: string;
  count: number;
  percent: number;
}

interface SimpleHorizontalBarChartProps {
  rows: Row[];
}

/** Assumes `rows` is already sorted (descending by share) by the
 * caller — matches the spec's "stacking the most preferred payment
 * method at the top" behavior, which lives in the backend query. */
export default function SimpleHorizontalBarChart({ rows }: SimpleHorizontalBarChartProps) {
  const maxPercent = Math.max(...rows.map((r) => r.percent), 1);

  return (
    <div className="space-y-4">
      {rows.map((r, i) => (
        <div key={i}>
          <div className="flex items-center justify-between text-sm mb-1.5">
            <span className="text-parang-text font-medium">{r.label}</span>
            <span className="font-semibold text-parang-text">{r.percent}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-accent-primary transition-all"
              style={{ width: `${(r.percent / maxPercent) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
