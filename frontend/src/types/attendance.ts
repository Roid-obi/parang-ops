export type ShiftType = "MORNING" | "MID_1" | "MID_2" | "NIGHT";
export type AttendanceStatus = "ON_TIME" | "LATE";

export const SHIFT_LABELS: Record<ShiftType, string> = {
  MORNING: "Morning Shift",
  MID_1: "Mid Shift 1",
  MID_2: "Mid Shift 2",
  NIGHT: "Night Shift",
};

/** The 4 canonical shift windows, purely for display (e.g. in the Add
 * Staff form's schedule hints or a future shift picker). */
export const SHIFT_WINDOWS: Record<ShiftType, string> = {
  MORNING: "06:00 - 15:00",
  MID_1: "09:00 - 18:00",
  MID_2: "12:00 - 20:00",
  NIGHT: "15:00 - 00:00",
};

export interface AttendanceLog {
  id: string;
  /** null once that staff member deleted their own account. */
  staffId: string | null;
  staffName: string;
  shift: ShiftType;
  clockIn: string;
  clockOut: string | null;
  totalMinutes: number | null;
  status: AttendanceStatus;
  lateMinutes: number;
  createdAt: string;
}

export interface PaginatedAttendanceLogs {
  items: AttendanceLog[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

/** The LOGGED-IN staff member's own attendance right now. */
export interface TodayStatus {
  active: boolean;
  /** false: the account has no staff profile, so it can't record attendance. */
  linked?: boolean;
  staffName?: string;
  shift?: ShiftType;
  status?: AttendanceStatus;
  startedAt?: string;
}

export interface AttendanceFilters {
  shift: ShiftType | "";
  status: AttendanceStatus | "";
}

export const EMPTY_ATTENDANCE_FILTERS: AttendanceFilters = { shift: "", status: "" };
