import { Request, Response } from "express";
import prisma from "../prismaClient";
import { dayOfWeekFor, evaluateCompliance } from "../utils/attendance";

const VALID_SHIFTS = ["MORNING", "MID_1", "MID_2", "NIGHT"];
const VALID_STATUSES = ["ON_TIME", "LATE"];
const STRICT_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/; // DD/MM/YYYY

function serializeLog(log: any) {
  return {
    id: log.id,
    staffId: log.staffId,
    staffName: log.staffName,
    shift: log.shift,
    clockIn: log.clockIn,
    clockOut: log.clockOut,
    totalMinutes: log.totalMinutes,
    status: log.status,
    lateMinutes: log.lateMinutes,
    createdAt: log.createdAt,
  };
}

/**
 * GET /api/attendance/logs
 * ?search= expects a strict DD/MM/YYYY date and filters to that
 * calendar day; anything not matching that exact shape is ignored
 * rather than erroring, per the spec's "strict string query parser."
 * ?shift= and ?status= filter exactly (the "Filters" panel).
 * Newest first, paginated.
 */
export async function getAttendanceLogs(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const shift = req.query.shift as string | undefined;
    const status = req.query.status as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "5", 10);

    const andConditions: any[] = [];
    const dateMatch = search.match(STRICT_DATE_RE);
    if (dateMatch) {
      const [, dd, mm, yyyy] = dateMatch;
      const start = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      if (!Number.isNaN(start.getTime())) {
        andConditions.push({ clockIn: { gte: start, lt: end } });
      }
    }
    if (shift && VALID_SHIFTS.includes(shift)) {
      andConditions.push({ shift });
    }
    if (status && VALID_STATUSES.includes(status)) {
      andConditions.push({ status });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.attendanceLog.findMany({
        where,
        orderBy: { clockIn: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.attendanceLog.count({ where }),
    ]);

    res.json({
      items: items.map(serializeLog),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getAttendanceLogs error:", error);
    res.status(500).json({ message: "Failed to fetch attendance logs" });
  }
}

/**
 * Attendance is always recorded for the person who is logged in: the
 * staff profile linked to the session's account. Nothing in the request
 * body can choose someone else, so nobody can clock in for a colleague.
 */
async function loggedInStaff(req: Request) {
  const staffId = req.auth?.staffId;
  if (!staffId) {
    return {
      error:
        "Akun ini belum terhubung ke data staf, jadi belum bisa absen. Minta owner menghubungkannya di halaman Pengguna.",
    } as const;
  }
  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    include: { schedules: true },
  });
  if (!staff) {
    return { error: "Data staf untuk akun ini tidak ditemukan." } as const;
  }
  return { staff };
}

/**
 * POST /api/attendance/check-in — for the logged-in staff member.
 * Rejects if they already have an open session (no clockOut yet).
 * Shift/status/lateMinutes are computed once here from the staff's
 * schedule entry for today's day of week — see utils/attendance.ts —
 * and never recalculated afterward.
 */
export async function checkIn(req: Request, res: Response) {
  try {
    const verified = await loggedInStaff(req);
    if ("error" in verified) {
      return res.status(400).json({ message: verified.error });
    }
    const { staff } = verified;
    const staffId = staff.id;

    const openSession = await prisma.attendanceLog.findFirst({
      where: { staffId, clockOut: null },
    });
    if (openSession) {
      return res.status(400).json({
        message: `${staff.nickname} is already checked in — check out first.`,
      });
    }

    const now = new Date();
    const today = dayOfWeekFor(now);
    const todaysSchedule = staff.schedules.find((s) => s.day === today);
    const { shift, status, lateMinutes } = evaluateCompliance(
      now,
      todaysSchedule?.startTime ?? null
    );

    const log = await prisma.attendanceLog.create({
      data: {
        staffId,
        staffName: staff.nickname,
        shift,
        clockIn: now,
        status,
        lateMinutes,
      },
    });

    res.status(201).json(serializeLog(log));
  } catch (error) {
    console.error("checkIn error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to check in",
    });
  }
}

/**
 * POST /api/attendance/check-out — for the logged-in staff member.
 * Closes their most recent open session, computing totalMinutes from
 * clockIn to now.
 */
export async function checkOut(req: Request, res: Response) {
  try {
    const verified = await loggedInStaff(req);
    if ("error" in verified) {
      return res.status(400).json({ message: verified.error });
    }
    const { staff } = verified;
    const staffId = staff.id;

    const openSession = await prisma.attendanceLog.findFirst({
      where: { staffId, clockOut: null },
      orderBy: { clockIn: "desc" },
    });
    if (!openSession) {
      return res.status(400).json({
        message: `${staff.nickname} doesn't have an active session to check out from.`,
      });
    }

    const now = new Date();
    const totalMinutes = Math.round((now.getTime() - openSession.clockIn.getTime()) / 60000);

    const log = await prisma.attendanceLog.update({
      where: { id: openSession.id },
      data: { clockOut: now, totalMinutes },
    });

    res.json(serializeLog(log));
  } catch (error) {
    console.error("checkOut error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to check out",
    });
  }
}

/**
 * GET /api/attendance/today-status
 * The LOGGED-IN staff member's own status: whether they currently have
 * an open session. Powers the "Today's Status" card and decides whether
 * the Absen button checks in or out. `linked: false` means the account
 * has no staff profile, so it can't record attendance at all.
 */
export async function getTodayStatus(req: Request, res: Response) {
  try {
    const staffId = req.auth?.staffId;
    if (!staffId) {
      return res.json({ active: false, linked: false });
    }
    const activeSession = await prisma.attendanceLog.findFirst({
      where: { staffId, clockOut: null },
      orderBy: { clockIn: "desc" },
    });

    if (!activeSession) {
      return res.json({ active: false, linked: true });
    }

    res.json({
      active: true,
      linked: true,
      staffName: activeSession.staffName,
      shift: activeSession.shift,
      status: activeSession.status,
      startedAt: activeSession.clockIn,
    });
  } catch (error) {
    console.error("getTodayStatus error:", error);
    res.status(500).json({ message: "Failed to fetch today's status" });
  }
}
