import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { DashboardMonth, formatMonthLabel } from "../../types/dashboard";

interface MonthPickerProps {
  value: DashboardMonth;
  onChange: (month: DashboardMonth) => void;
  /** Months that actually have data, newest first. */
  options: DashboardMonth[];
}

/**
 * The Dashboard's only control: which month the whole page is showing.
 *
 * Offers the months that actually have sales or purchases rather than an
 * open-ended date input, so every choice leads somewhere — and always
 * includes the currently selected month even if it has since emptied
 * out, so the button can never show a value that isn't in its own list.
 */
export default function MonthPicker({ value, onChange, options }: MonthPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const months = value && !options.includes(value) ? [value, ...options] : options;

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md border border-parang-outline bg-white px-4 py-2.5 text-sm font-semibold text-parang-text hover:bg-gray-50"
      >
        <CalendarDays className="h-4 w-4 text-parang-subtle" />
        {value ? formatMonthLabel(value) : "Loading…"}
        <ChevronDown className="h-4 w-4 text-parang-subtle" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full z-30 mt-2 max-h-80 w-56 overflow-y-auto rounded-lg border border-parang-outline/40 bg-white py-1.5 shadow-xl"
        >
          {months.length === 0 ? (
            <p className="px-4 py-3 text-sm text-parang-subtle">
              No sales or purchases recorded yet.
            </p>
          ) : (
            months.map((month) => (
              <button
                key={month}
                type="button"
                role="option"
                aria-selected={month === value}
                onClick={() => {
                  onChange(month);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-4 py-2 text-left text-sm hover:bg-gray-50 ${
                  month === value ? "font-semibold text-parang-text" : "text-parang-subtle"
                }`}
              >
                {formatMonthLabel(month)}
                {month === value && <Check className="h-4 w-4 text-accent-primary" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
