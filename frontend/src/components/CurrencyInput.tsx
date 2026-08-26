/**
 * Money field that formats while you type — "150000" shows as
 * "150.000" (id-ID grouping), while the value handed back to the form
 * stays a plain digit string so every existing `Number(form.x)` keeps
 * working unchanged.
 *
 * A text input rather than type="number": number inputs can't render
 * separators at all, and their spinners/scroll-to-change are actively
 * unhelpful for prices.
 */
export default function CurrencyInput({
  value,
  onChange,
  placeholder = "0",
  prefix = "Rp",
  className = "",
}: {
  /** Raw digits, e.g. "150000". */
  value: string;
  /** Receives raw digits — never the formatted string. */
  onChange: (raw: string) => void;
  placeholder?: string;
  prefix?: string;
  className?: string;
}) {
  const digits = value.replace(/\D/g, "");
  const formatted = digits ? Number(digits).toLocaleString("id-ID") : "";

  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-parang-subtle pointer-events-none">
        {prefix}
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={formatted}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        placeholder={placeholder}
        className={`input pl-10 font-mono ${className}`}
      />
    </div>
  );
}
