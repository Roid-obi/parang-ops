import { Request, Response } from "express";
import prisma from "../prismaClient";

const VALID_POSITIONS = [
  "CEO",
  "COO",
  "ACCOUNTING",
  "PURCHASING",
  "MANAGER_OPERATIONAL",
  "SPV",
  "SOCIAL_MEDIA_SPECIALIST",
  "HEAD_INVENTORY",
  "EVENT_COORDINATOR",
  "HEAD_BARISTA",
  "BARISTA",
  "HEAD_PARKING",
  "PARKING",
];
const VALID_EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME"];
const VALID_DAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

function serializeStaff(staff: any) {
  return {
    id: staff.id,
    fullName: staff.fullName,
    nickname: staff.nickname,
    position: staff.position,
    employmentType: staff.employmentType,
    photoUrl: staff.photoUrl,
    // pin intentionally omitted — never returned to the client
    schedules: staff.schedules?.map((s: any) => ({
      id: s.id,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
    createdAt: staff.createdAt,
    updatedAt: staff.updatedAt,
  };
}

/**
 * GET /api/staff
 * ?search= matches fullName or nickname. ?position= and
 * ?employmentType= filter exactly. ?day= filters to staff who have a
 * schedule entry on that day of week (all map to the "Filters" panel
 * on the Team Parang grid). ?limit= large (e.g. 1000) doubles as the
 * "fetch all for a dropdown" call used by the attendance check-in modal.
 */
export async function getStaff(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const position = req.query.position as string | undefined;
    const employmentType = req.query.employmentType as string | undefined;
    const day = req.query.day as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        OR: [
          { fullName: { contains: search, mode: "insensitive" as const } },
          { nickname: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (position && VALID_POSITIONS.includes(position)) {
      andConditions.push({ position });
    }
    if (employmentType && VALID_EMPLOYMENT_TYPES.includes(employmentType)) {
      andConditions.push({ employmentType });
    }
    if (day && VALID_DAYS.includes(day)) {
      andConditions.push({ schedules: { some: { day } } });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.staff.findMany({
        where,
        include: { schedules: true },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.staff.count({ where }),
    ]);

    res.json({
      items: items.map(serializeStaff),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("getStaff error:", error);
    res.status(500).json({ message: "Failed to fetch staff" });
  }
}

/**
 * GET /api/staff/:id
 */
export async function getStaffById(req: Request, res: Response) {
  try {
    const staff = await prisma.staff.findUnique({
      where: { id: req.params.id },
      include: { schedules: true },
    });
    if (!staff) {
      return res.status(404).json({ message: "Staff member not found" });
    }
    res.json(serializeStaff(staff));
  } catch (error) {
    console.error("getStaffById error:", error);
    res.status(500).json({ message: "Failed to fetch staff member" });
  }
}

/**
 * POST /api/staff
 * Body: { fullName, nickname, position, employmentType, photoUrl, pin,
 *         schedules: [{ day, startTime, endTime }] }
 * Photo, name, nickname, and PIN are all required — matching the
 * spec's "strictly required" fields (PIN is a necessary addition
 * beyond the reference screenshot; see README).
 */
export async function createStaff(req: Request, res: Response) {
  try {
    const { fullName, nickname, position, employmentType, photoUrl, pin, schedules } =
      req.body;

    if (!fullName || !nickname || !photoUrl) {
      return res.status(400).json({
        message: "fullName, nickname, and photoUrl are required fields",
      });
    }
    if (!position || !VALID_POSITIONS.includes(position)) {
      return res.status(400).json({
        message: `position must be one of ${VALID_POSITIONS.join(", ")}`,
      });
    }
    if (!employmentType || !VALID_EMPLOYMENT_TYPES.includes(employmentType)) {
      return res.status(400).json({
        message: `employmentType must be one of ${VALID_EMPLOYMENT_TYPES.join(", ")}`,
      });
    }
    if (!pin || !/^\d{4}$/.test(pin)) {
      return res.status(400).json({ message: "pin must be exactly 4 digits" });
    }

    const scheduleRows = Array.isArray(schedules)
      ? schedules
          .filter((s: any) => s.day && VALID_DAYS.includes(s.day) && s.startTime && s.endTime)
          .map((s: any) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime }))
      : [];

    const staff = await prisma.staff.create({
      data: {
        fullName,
        nickname,
        position,
        employmentType,
        photoUrl,
        pin,
        schedules: { create: scheduleRows },
      },
      include: { schedules: true },
    });

    res.status(201).json(serializeStaff(staff));
  } catch (error) {
    console.error("createStaff error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create staff member",
    });
  }
}
