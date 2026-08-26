import { ShiftType, DayOfWeek } from "@prisma/client";

const TOLERANCE_MINUTES = 20;

/** The cafe's 4 canonical shift windows, keyed by their start time in
 * minutes-since-midnight. Used to classify which shift a scheduled
 * (or, absent a schedule, actual) start time belongs to. */
const SHIFT_START_MINUTES: Record<ShiftType, number> = {
  MORNING: 6 * 60, // 06:00
  MID_1: 9 * 60, // 09:00
  MID_2: 12 * 60, // 12:00
  NIGHT: 15 * 60, // 15:00
};

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

export function dayOfWeekFor(date: Date): DayOfWeek {
  return JS_DAY_TO_ENUM[date.getDay()];
}

/** Parses "HH:MM" into minutes since midnight. */
export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Classifies a "HH:MM" start time into the nearest of the 4
 * canonical shift windows by absolute distance — used both to label
 * a staff member's scheduled shift and, when no schedule exists for
 * that day, to classify an actual clock-in time directly. */
export function classifyShift(startTime: string): ShiftType {
  const minutes = parseTimeToMinutes(startTime);
  let closest: ShiftType = "MORNING";
  let closestDiff = Infinity;
  for (const shift of Object.keys(SHIFT_START_MINUTES) as ShiftType[]) {
    const diff = Math.abs(SHIFT_START_MINUTES[shift] - minutes);
    if (diff < closestDiff) {
      closestDiff = diff;
      closest = shift;
    }
  }
  return closest;
}

export interface ComplianceResult {
  shift: ShiftType;
  status: "ON_TIME" | "LATE";
  lateMinutes: number;
}

/**
 * Evaluates a check-in against a staff member's scheduled start time
 * for that day of week (a 20-minute grace period, per the spec).
 * `scheduledStartTime` is "HH:MM" or null if the staff has no
 * schedule entry for that day — in which case lateness can't be
 * measured, so the session defaults to ON_TIME and the shift is
 * classified directly off the actual clock-in time instead.
 */
export function evaluateCompliance(
  clockIn: Date,
  scheduledStartTime: string | null
): ComplianceResult {
  const clockInMinutes = clockIn.getHours() * 60 + clockIn.getMinutes();

  if (!scheduledStartTime) {
    return {
      shift: classifyShift(
        `${clockIn.getHours().toString().padStart(2, "0")}:${clockIn
          .getMinutes()
          .toString()
          .padStart(2, "0")}`
      ),
      status: "ON_TIME",
      lateMinutes: 0,
    };
  }

  const scheduledMinutes = parseTimeToMinutes(scheduledStartTime);
  const lateMinutes = Math.max(0, clockInMinutes - scheduledMinutes);

  return {
    shift: classifyShift(scheduledStartTime),
    status: lateMinutes <= TOLERANCE_MINUTES ? "ON_TIME" : "LATE",
    lateMinutes,
  };
}
