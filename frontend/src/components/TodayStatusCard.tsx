import { useEffect, useState } from "react";
import { SHIFT_LABELS, TodayStatus } from "../types/attendance";

function formatElapsed(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m`;
}

interface TodayStatusCardProps {
  status: TodayStatus | null;
}

/** Ticks its own "time elapsed" display client-side every 30s rather
 * than re-fetching from the server, so the card stays live without
 * hammering the API. */
export default function TodayStatusCard({ status }: TodayStatusCardProps) {
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (!status?.active) return;
    const interval = setInterval(() => forceTick((t) => t + 1), 30_000);
    return () => clearInterval(interval);
  }, [status?.active]);

  return (
    <div className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-6">
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">
          Today's Status
        </p>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <h2 className="text-2xl font-bold text-parang-text">
          {status?.active ? "Active Session" : "Inactive Session"}
        </h2>
        <span
          className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
            status?.active
              ? status.status === "LATE"
                ? "bg-amber-100 text-amber-800"
                : "bg-status-instockBg text-status-instock"
              : "bg-gray-100 text-parang-subtle"
          }`}
        >
          {status?.active ? (status.status === "LATE" ? "LATE" : "ON TIME") : "—"}
        </span>
      </div>

      {status?.active ? (
        <>
          <p className="text-sm text-parang-subtle mb-4">
            Started by <span className="font-medium text-parang-text">{status.staffName}</span>{" "}
            at{" "}
            {new Date(status.startedAt!).toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <div className="flex items-center justify-between pt-4 border-t border-parang-divider">
            <div>
              <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                Current Shift
              </p>
              <p className="font-semibold text-parang-text">
                {SHIFT_LABELS[status.shift!]}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1">
                Time Elapsed
              </p>
              <p className="font-semibold text-parang-text font-mono">
                {formatElapsed(status.startedAt!)}
              </p>
            </div>
          </div>
        </>
      ) : (
        <p className="text-sm text-parang-subtle pt-4 border-t border-parang-divider">
          No staff currently checked in.
        </p>
      )}
    </div>
  );
}
