interface SegmentedToggleOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedToggleProps<T extends string> {
  options: SegmentedToggleOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** `UISegmentedControl`-style toggle — the Dashboard's Daily/Weekly
 * switches (header + Sales Trend card independently), meant to extend
 * to every other page's own period/view toggles. */
export default function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: SegmentedToggleProps<T>) {
  return (
    <div className="inline-flex items-center gap-0.5 bg-gray-100 rounded-lg p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`min-h-[48px] px-3.5 rounded-md text-sm font-medium transition-colors ${
            value === opt.value
              ? "bg-white text-parang-text shadow-sm"
              : "text-parang-subtle hover:text-parang-text"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
