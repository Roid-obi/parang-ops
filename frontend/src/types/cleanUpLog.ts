export type CleanUpSession = "MORNING" | "SHIFT_SWITCH" | "CLOSING";

export const SESSION_LABELS: Record<CleanUpSession, string> = {
  MORNING: "Morning",
  SHIFT_SWITCH: "Shift Switch",
  CLOSING: "Closing",
};

export const SESSION_ORDER: CleanUpSession[] = ["MORNING", "SHIFT_SWITCH", "CLOSING"];

export type CleanUpArea =
  | "BAR"
  | "GUEST"
  | "TOILET"
  | "OUTSIDE"
  | "KITCHEN"
  | "CASHIER"
  | "DATA"
  | "MUSHOLA";

export const AREA_LABELS: Record<CleanUpArea, string> = {
  BAR: "Bar",
  GUEST: "Guest",
  TOILET: "K. Mandi",
  OUTSIDE: "Luar",
  KITCHEN: "Dapur",
  CASHIER: "Kasir",
  DATA: "Data",
  MUSHOLA: "Mushola",
};

/** Exact hex values as specified — deliberately not mapped through
 * Tailwind's palette, since these are fixed brand/area colors, not
 * design-system tokens. */
export const AREA_COLORS: Record<CleanUpArea, string> = {
  BAR: "#FF3B2F",
  GUEST: "#FFBE00",
  TOILET: "#00C059",
  OUTSIDE: "#229EFF",
  KITCHEN: "#39D4DF",
  CASHIER: "#A478FF",
  DATA: "#F14CFF",
  MUSHOLA: "#915039",
};

export type TaskRecurrence = "ONE_TIME" | "ROUTINE" | "DATE_RANGE";

export const RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  ROUTINE: "Routine (every day)",
  ONE_TIME: "One-time (just today)",
  DATE_RANGE: "Date range",
};

export interface CleanUpTask {
  id: string;
  name: string;
  session: CleanUpSession;
  area: CleanUpArea;
  requiresNotes: boolean;
  notesLabel: string | null;
  assignedStaff: string | null;
  recurrence: TaskRecurrence;
  specificDate: string | null;
  rangeStart: string | null;
  rangeEnd: string | null;
  sortOrder: number;
  /** The date this particular view is for (YYYY-MM-DD) — the
   * completion fields below are always relative to this date, not
   * some global state. */
  date: string;
  completed: boolean;
  completedAt: string | null;
  completedBy: string | null;
  notes: string | null;
}

export interface NewCleanUpTaskForm {
  name: string;
  session: CleanUpSession;
  area: CleanUpArea;
  requiresNotes: boolean;
  notesLabel: string;
  assignedStaff: string;
  recurrence: TaskRecurrence;
  specificDate: string; // YYYY-MM-DD
  rangeStart: string;
  rangeEnd: string;
}

export interface CleanUpHistoryDay {
  date: string;
  totalTasks: number;
  completedTasks: number;
}
