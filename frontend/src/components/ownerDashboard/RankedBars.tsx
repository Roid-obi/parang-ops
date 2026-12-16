import { formatRupiah } from "../purchases/format";

const TOP_COUNT = 6;

interface RankedBarsProps {
  /** Largest first. */
  rows: { label: string; total: number }[];
  emptyText: string;
}

/** Horizontal bars for the six largest, with the rest as "Lainnya", so
 * the rows still add up to the total. */
export default function RankedBars({ rows, emptyText }: RankedBarsProps) {
  if (rows.length === 0) return <p className="text-sm text-parang-subtle">{emptyText}</p>;

  const rest = rows.slice(TOP_COUNT);
  const shown = rows.slice(0, TOP_COUNT);
  if (rest.length > 0) {
    shown.push({
      label: `Lainnya (${rest.length})`,
      total: rest.reduce((sum, row) => sum + row.total, 0),
    });
  }
  const largest = Math.max(...shown.map((row) => row.total));
  const total = rows.reduce((sum, row) => sum + row.total, 0);

  return (
    <ul className="space-y-3">
      {shown.map((row, i) => {
        const share = total > 0 ? Math.round((row.total / total) * 100) : 0;
        return (
          <li key={i} title={`${row.label}: ${formatRupiah(row.total)} (${share}%)`}>
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="min-w-0 text-parang-text">{row.label}</span>
              <span className="shrink-0 font-mono text-parang-text">{formatRupiah(row.total)}</span>
            </div>
            <div className="mt-1 h-2">
              <div
                className="h-full rounded-r bg-accent-primary"
                style={{ width: `${largest > 0 ? Math.max(0, (row.total / largest) * 100) : 0}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
