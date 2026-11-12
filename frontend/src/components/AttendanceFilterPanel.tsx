import { useState } from "react";
import { AttendanceFilters, AttendanceStatus, SHIFT_LABELS, ShiftType } from "../types/attendance";

interface AttendanceFilterPanelProps {
  initialFilters: AttendanceFilters;
  onApply: (filters: AttendanceFilters) => void;
  onReset: () => void;
  onClose: () => void;
}

export default function AttendanceFilterPanel({
  initialFilters,
  onApply,
  onReset,
  onClose,
}: AttendanceFilterPanelProps) {
  const [draft, setDraft] = useState<AttendanceFilters>(initialFilters);

  function update<K extends keyof AttendanceFilters>(key: K, value: AttendanceFilters[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-[300px] max-h-[70vh] overflow-y-auto bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-parang-text">Filters</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-parang-subtle hover:text-parang-text"
        >
          Close
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Shift</p>
          <select
            value={draft.shift}
            onChange={(e) => update("shift", e.target.value as ShiftType | "")}
            className="input"
          >
            <option value="">All shifts</option>
            {(Object.entries(SHIFT_LABELS) as [ShiftType, string][]).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Compliance</p>
          <div className="flex gap-2">
            {(["ON_TIME", "LATE"] as AttendanceStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => update("status", draft.status === status ? "" : status)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.status === status
                    ? "bg-accent-primary text-white border-accent-primary"
                    : "border-parang-outline text-parang-text hover:bg-gray-50"
                }`}
              >
                {status === "ON_TIME" ? "On Time" : "Late"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-between gap-3 mt-5 pt-4 border-t border-parang-divider">
        <button
          type="button"
          onClick={onReset}
          className="text-sm font-medium text-parang-subtle hover:text-parang-text"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={() => onApply(draft)}
          className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
        >
          Apply Filters
        </button>
      </div>
    </div>
  );
}
