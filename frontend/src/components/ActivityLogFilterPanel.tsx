import { useEffect, useState } from "react";
import { ActivityAction, ActivityLogFilterState } from "../types/activityLog";
import { fetchActivityLogEntityTypes } from "../api/activityLog";

const ACTION_OPTIONS: { value: ActivityAction; label: string }[] = [
  { value: "CREATE", label: "Dibuat" },
  { value: "UPDATE", label: "Diubah" },
  { value: "DELETE", label: "Dihapus" },
];

interface ActivityLogFilterPanelProps {
  initialFilters: ActivityLogFilterState;
  onApply: (filters: ActivityLogFilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

/** Same "draft state + Apply/Reset" shape as PurchaseFilterPanel/
 * CategoryFilterPanel — a bespoke sibling rather than a shared generic
 * component, matching how every other list page's filter panel in this
 * app is built. */
export default function ActivityLogFilterPanel({
  initialFilters,
  onApply,
  onReset,
  onClose,
}: ActivityLogFilterPanelProps) {
  const [draft, setDraft] = useState<ActivityLogFilterState>(initialFilters);
  const [entityTypes, setEntityTypes] = useState<string[]>([]);

  useEffect(() => {
    fetchActivityLogEntityTypes()
      .then(setEntityTypes)
      .catch((err) => console.error("Failed to load activity log modules:", err));
  }, []);

  function update<K extends keyof ActivityLogFilterState>(key: K, value: ActivityLogFilterState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-[340px] max-h-[70vh] overflow-y-auto bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-parang-text">Filters</h3>
        <button type="button" onClick={onClose} className="text-xs text-parang-subtle hover:text-parang-text">
          Close
        </button>
      </div>

      <div className="space-y-4">
        <FilterField label="Modul">
          <select
            value={draft.entityType}
            onChange={(e) => update("entityType", e.target.value)}
            className="input"
          >
            <option value="">Semua Modul</option>
            {entityTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </FilterField>

        <div>
          <p className="text-sm font-medium text-parang-text mb-2">Aksi</p>
          <div className="flex flex-wrap gap-2">
            {ACTION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update("action", draft.action === opt.value ? "" : opt.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                  draft.action === opt.value
                    ? "bg-accent-primary text-white border-accent-primary"
                    : "border-parang-outline text-parang-neutral hover:bg-gray-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FilterField label="Dari Tanggal">
          <input
            type="date"
            value={draft.from}
            onChange={(e) => update("from", e.target.value)}
            className="input"
          />
        </FilterField>

        <FilterField label="Sampai Tanggal">
          <input
            type="date"
            value={draft.to}
            onChange={(e) => update("to", e.target.value)}
            className="input"
          />
        </FilterField>
      </div>

      <div className="flex justify-between items-center gap-3 pt-5 mt-5 border-t border-parang-divider">
        <button
          type="button"
          onClick={onReset}
          className="text-sm font-medium text-parang-subtle hover:text-status-low"
        >
          Reset all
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

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-parang-text mb-1.5">{label}</span>
      {children}
    </label>
  );
}
