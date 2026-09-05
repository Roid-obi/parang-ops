import { useEffect, useRef, useState } from "react";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Optional secondary line shown under the option (e.g. current
   * stock, or a staff member's full name) to help disambiguate. */
  meta?: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  /** Accept a typed value that matches no option, rather than leaving
   * the field empty — for fields where the list is a convenience, not
   * a constraint (Add New Category's Inventory Type, which is free-form
   * by design). Off by default: every other use here must reference an
   * existing record. */
  allowCustom?: boolean;
}

/**
 * The app's searchable combobox — type a few letters to filter, click
 * or press Enter to confirm. Used anywhere a plain <select> would be
 * too long to scan: Supplier/Item on New Purchase, Inventory
 * Type/Category, source pickers on the Repacked/Prep Items modals, and
 * the Product recipe's ingredient rows.
 *
 * Selection-only by default: typing without picking an option leaves
 * the underlying value empty, since those fields must reference an
 * existing record rather than an arbitrary string. Pass `allowCustom`
 * for the one field where free text is legitimate.
 */
export default function Combobox({
  options,
  value,
  onChange,
  placeholder,
  emptyMessage = "No matches",
  disabled = false,
  allowCustom = false,
}: ComboboxProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  // When typing invalidates the current value (see onChange handler
  // below), we fire onChange("") ourselves — that's about to trigger
  // the sync effect below via the `value` dependency, which would
  // otherwise immediately blank out the very text the user just typed.
  // This flag tells that one effect run to skip itself, while still
  // reacting normally to *externally* driven value changes (e.g. a
  // parent resetting this field because a related pick changed).
  const suppressNextSync = useRef(false);

  useEffect(() => {
    if (suppressNextSync.current) {
      suppressNextSync.current = false;
      return;
    }
    const match = options.find((o) => o.value === value);
    if (match) {
      setQuery(match.label);
    } else if (allowCustom) {
      setQuery(value);
    } else {
      setQuery("");
    }
  }, [value, options, allowCustom]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = query
    ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()))
    : options;

  function selectOption(opt: ComboboxOption) {
    onChange(opt.value);
    setQuery(opt.label);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (filtered.length > 0) selectOption(filtered[0]);
      else if (allowCustom && query.trim()) {
        onChange(query.trim());
        setOpen(false);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        type="text"
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (allowCustom) {
            // Free-text field: what's typed IS the value, no
            // confirmation step to invalidate.
            suppressNextSync.current = true;
            onChange(e.target.value);
          } else if (value) {
            suppressNextSync.current = true;
            onChange(""); // typing invalidates the previous selection until confirmed
          }
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        className="input disabled:bg-gray-50 disabled:text-parang-subtle"
      />
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-parang-outline/40 rounded-md shadow-lg">
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-sm text-parang-subtle">{emptyMessage}</p>
          ) : (
            filtered.map((opt) => (
              <button
                type="button"
                key={opt.value}
                onClick={() => selectOption(opt)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 text-parang-text"
              >
                {opt.label}
                {opt.meta && <span className="block text-xs text-parang-subtle">{opt.meta}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
