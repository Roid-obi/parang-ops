/** Qualitative palette for multi-segment charts (donut slices, bar
 * categories), matching the app's existing design tokens where
 * possible. Indexed by position, not by meaning — callers map their
 * own categories to these in a fixed order so colors stay consistent
 * across re-renders. */
export const CHART_PALETTE = [
  "#151C27", // parang-text
  "#2563EB", // blue
  "#F59E0B", // amber
  "#15803D", // status-instock
  "#BA1A1A", // status-error
  "#7C3AED", // violet
];
