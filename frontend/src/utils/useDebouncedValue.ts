import { useEffect, useState } from "react";

/** Trails `value` by `delayMs` of quiet — feed a search box's state
 * through this before it reaches a fetch's deps, so typing "susu"
 * sends one request instead of four. */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
