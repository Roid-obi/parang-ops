export type EmploymentType = "FULL_TIME" | "PART_TIME";

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  FULL_TIME: "Full-Time",
  PART_TIME: "Part-Time",
};

export type StaffPosition =
  | "CEO"
  | "COO"
  | "ACCOUNTING"
  | "PURCHASING"
  | "MANAGER_OPERATIONAL"
  | "SPV"
  | "SOCIAL_MEDIA_SPECIALIST"
  | "HEAD_INVENTORY"
  | "EVENT_COORDINATOR"
  | "HEAD_BARISTA"
  | "BARISTA"
  | "HEAD_PARKING"
  | "PARKING";

export const POSITION_LABELS: Record<StaffPosition, string> = {
  CEO: "CEO",
  COO: "COO",
  ACCOUNTING: "Accounting",
  PURCHASING: "Purchasing",
  MANAGER_OPERATIONAL: "Manager Operational",
  SPV: "SPV",
  SOCIAL_MEDIA_SPECIALIST: "Social Media Specialist",
  HEAD_INVENTORY: "Head Inventory",
  EVENT_COORDINATOR: "Event Coordinator",
  HEAD_BARISTA: "Head Barista",
  BARISTA: "Barista",
  HEAD_PARKING: "Head Parking",
  PARKING: "Parking",
};

/** The 6 operational categories from the spec — presentation-only
 * grouping for the Position dropdown and filter panel. */
export const POSITION_GROUPS: { label: string; positions: StaffPosition[] }[] = [
  { label: "Executive Leadership", positions: ["CEO", "COO"] },
  { label: "Administration & Finance", positions: ["ACCOUNTING", "PURCHASING"] },
  { label: "Management & Operations", positions: ["MANAGER_OPERATIONAL", "SPV"] },
  {
    label: "Back-of-House & Specialization",
    positions: ["SOCIAL_MEDIA_SPECIALIST", "HEAD_INVENTORY", "EVENT_COORDINATOR"],
  },
  { label: "Front-of-House Coffee Bar", positions: ["HEAD_BARISTA", "BARISTA"] },
  { label: "Facility Security & Logistics", positions: ["HEAD_PARKING", "PARKING"] },
];

export type DayOfWeek =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export const DAYS_OF_WEEK: DayOfWeek[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

export const DAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export const DAY_SHORT_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};

export interface StaffScheduleEntry {
  id: string;
  day: DayOfWeek;
  startTime: string; // "HH:MM"
  endTime: string;
}

export interface Staff {
  id: string;
  fullName: string;
  nickname: string;
  position: StaffPosition;
  employmentType: EmploymentType;
  photoUrl: string;
  schedules: StaffScheduleEntry[];
  createdAt: string;
  updatedAt: string;
}

/** One row in the Add Staff modal's Flexible Schedule block. */
export interface NewScheduleRow {
  rowId: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
}

export interface NewStaffForm {
  fullName: string;
  nickname: string;
  position: StaffPosition | "";
  employmentType: EmploymentType | "";
  photoUrl: string;
  /** Not in the reference screenshot — added because check-in/out
   * can't verify identity without one. See README. */
  pin: string;
  schedules: NewScheduleRow[];
}

export interface StaffFilters {
  position: StaffPosition | "";
  employmentType: EmploymentType | "";
  day: DayOfWeek | "";
}

export const EMPTY_STAFF_FILTERS: StaffFilters = {
  position: "",
  employmentType: "",
  day: "",
};

export interface PaginatedStaff {
  items: Staff[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

/** Condenses a staff member's schedule into a compact summary like
 * "Mon - Fri, 08:00 - 17:00", grouping consecutive days that share
 * the same start/end time — matches the card examples in the
 * reference screenshot. Entries with distinct time ranges are joined
 * with "; ". */
export function summarizeSchedule(schedules: StaffScheduleEntry[]): string {
  if (schedules.length === 0) return "No schedule set";

  const byTimeRange = new Map<string, DayOfWeek[]>();
  for (const s of schedules) {
    const key = `${s.startTime}-${s.endTime}`;
    const days = byTimeRange.get(key) ?? [];
    days.push(s.day);
    byTimeRange.set(key, days);
  }

  const groupSummaries: string[] = [];
  for (const [timeRange, days] of byTimeRange) {
    const [start, end] = timeRange.split("-");
    const indices = days
      .map((d) => DAYS_OF_WEEK.indexOf(d))
      .sort((a, b) => a - b);

    const ranges: string[] = [];
    let rangeStart = indices[0];
    let prev = indices[0];
    for (let i = 1; i <= indices.length; i++) {
      const current = indices[i];
      if (current === prev + 1) {
        prev = current;
        continue;
      }
      ranges.push(
        rangeStart === prev
          ? DAY_SHORT_LABELS[DAYS_OF_WEEK[rangeStart]]
          : `${DAY_SHORT_LABELS[DAYS_OF_WEEK[rangeStart]]} - ${DAY_SHORT_LABELS[DAYS_OF_WEEK[prev]]}`
      );
      rangeStart = current;
      prev = current;
    }

    groupSummaries.push(`${ranges.join(", ")}, ${start} - ${end}`);
  }

  return groupSummaries.join("; ");
}
