import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { fetchCleanUpHistory } from "../api/cleanUpLog";
import { CleanUpHistoryDay } from "../types/cleanUpLog";

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

interface CleanUpHistoryModalProps {
  onClose: () => void;
  onSelectDate: (date: string) => void;
}

/** An audit view of the last two weeks' completion rates — matches
 * the log book's own "Audit Opening/Switch Shift/Closing — Paraf
 * Manager" sign-off lines, giving a manager a quick per-day compliance
 * check instead of having to flip through the daily board one day at
 * a time. Clicking a day jumps the main board to that date. */
export default function CleanUpHistoryModal({ onClose, onSelectDate }: CleanUpHistoryModalProps) {
  const [days, setDays] = useState<CleanUpHistoryDay[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCleanUpHistory(14)
      .then((data) => setDays(data.items))
      .catch((err) => console.error("Failed to load history:", err))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <div>
            <h2 className="text-lg font-semibold text-parang-text">History</h2>
            <p className="text-xs text-parang-subtle">Last 14 days' completion rate</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-4">
          {loading ? (
            <p className="text-sm text-parang-subtle py-6 text-center">Loading...</p>
          ) : (
            <div className="space-y-2">
              {days.map((day) => {
                const pct = day.totalTasks > 0 ? Math.round((day.completedTasks / day.totalTasks) * 100) : 0;
                const complete = day.totalTasks > 0 && day.completedTasks === day.totalTasks;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      onSelectDate(day.date);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-md border border-parang-divider hover:bg-gray-50 text-left"
                  >
                    <span className="text-sm font-medium text-parang-text">
                      {formatDate(day.date)}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-mono text-parang-subtle">
                        {day.completedTasks}/{day.totalTasks}
                      </span>
                      <span
                        className={`text-[10px] font-bold tracking-wide px-2 py-1 rounded-full ${
                          complete
                            ? "bg-status-instockBg text-status-instock"
                            : day.completedTasks === 0
                            ? "bg-gray-100 text-parang-subtle"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {complete ? "COMPLETE" : `${pct}%`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
