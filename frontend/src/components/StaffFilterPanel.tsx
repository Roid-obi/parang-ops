import { useState } from "react";
import {
  DAYS_OF_WEEK,
  DAY_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  EmploymentType,
  POSITION_GROUPS,
  POSITION_LABELS,
  StaffFilters,
} from "../types/staff";

interface StaffFilterPanelProps {
  initialFilters: StaffFilters;
  onApply: (filters: StaffFilters) => void;
  onReset: () => void;
  onClose: () => void;
}

/** Maps directly to the categorical fields set in the Add New Staff
 * modal: Employment Type, Position (grouped the same way), and which
 * day a staff member's Flexible Schedule covers. */
export default function StaffFilterPanel({
  initialFilters,
  onApply,
  onReset,
  onClose,
}: StaffFilterPanelProps) {
  const [draft, setDraft] = useState<StaffFilters>(initialFilters);

  function update<K extends keyof StaffFilters>(key: K, value: StaffFilters[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-[340px] bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5 max-h-[70vh] overflow-y-auto">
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
          <p className="text-sm font-medium text-parang-text mb-2">Employment Type</p>
          <div className="flex gap-2">
            {(Object.entries(EMPLOYMENT_TYPE_LABELS) as [EmploymentType, string][]).map(
              ([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => update("employmentType", draft.employmentType === value ? "" : value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                    draft.employmentType === value
                      ? "bg-accent-primary text-white border-accent-primary"
                      : "border-parang-outline text-parang-text hover:bg-gray-50"
                  }`}
                >
                  {label}
                </button>
              )
            )}
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Position</p>
          <select
            value={draft.position}
            onChange={(e) => update("position", e.target.value as StaffFilters["position"])}
            className="input"
          >
            <option value="">All positions</option>
            {POSITION_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.positions.map((pos) => (
                  <option key={pos} value={pos}>
                    {POSITION_LABELS[pos]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Active Day</p>
          <select
            value={draft.day}
            onChange={(e) => update("day", e.target.value as StaffFilters["day"])}
            className="input"
          >
            <option value="">Any day</option>
            {DAYS_OF_WEEK.map((day) => (
              <option key={day} value={day}>
                {DAY_LABELS[day]}
              </option>
            ))}
          </select>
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
