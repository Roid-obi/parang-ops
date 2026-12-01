import { Request, Response } from "express";
import prisma from "../prismaClient";
import { diffFields, logActivity } from "../utils/activityLog";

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

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Keeps only well-formed schedule rows ({ day, startTime "HH:MM",
 * endTime "HH:MM" }) — shared by create and update so both accept
 * exactly the same shape. */
function sanitizeSchedules(schedules: unknown) {
  if (!Array.isArray(schedules)) return [];
  return schedules
    .filter(
      (s: any) =>
        s &&
        VALID_DAYS.includes(s.day) &&
        TIME_PATTERN.test(s.startTime ?? "") &&
        TIME_PATTERN.test(s.endTime ?? "")
    )
    .map((s: any) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime }));
}

/** The PIN doubles as the app-wide unlock PIN (authController's
 * verifyPin matches the digits against EVERY staff member), so two
 * staff sharing one PIN would make the unlock ambiguous — whoever
 * comes first in the table always wins. True if a staff member other
 * than `excludeId` already uses this PIN. */
async function isPinTaken(pin: string, excludeId?: string) {
  const clash = await prisma.staff.findFirst({
    where: { pin, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { id: true },
  });
  return clash !== null;
}

/** One comparable string per schedule list for the activity-log diff,
 * e.g. "MONDAY 09:00-17:00, TUESDAY 09:00-17:00". */
function scheduleSignature(schedules: { day: string; startTime: string; endTime: string }[]) {
  return schedules
    .map((s) => ({ s, key: `${s.day} ${s.startTime}-${s.endTime}` }))
    .sort(
      (a, b) =>
        VALID_DAYS.indexOf(a.s.day) - VALID_DAYS.indexOf(b.s.day) || a.key.localeCompare(b.key)
    )
    .map((x) => x.key)
    .join(", ");
}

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

    // photoUrl is optional: staff without one get the frontend's
    // default avatar (frontend/public/default-avatar.jpg).
    if (!fullName || !nickname) {
      return res.status(400).json({
        message: "fullName and nickname are required fields",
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

    if (await isPinTaken(pin)) {
      return res
        .status(409)
        .json({ message: "This PIN is already used by another staff member." });
    }

    const scheduleRows = sanitizeSchedules(schedules);

    const staff = await prisma.staff.create({
      data: {
        fullName,
        nickname,
        position,
        employmentType,
        photoUrl: typeof photoUrl === "string" ? photoUrl : "",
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

/** Editing and deleting are personal-account actions: only the staff
 * member currently unlocked on the device (X-Actor-Id, see
 * middleware/actor.ts) may change or delete their OWN account.
 * Sends a 403 and returns false for anyone else. */
function ensureOwnAccount(req: Request, res: Response, staffId: string) {
  if (req.actorId !== staffId) {
    res.status(403).json({ message: "You can only change your own account." });
    return false;
  }
  return true;
}

const STAFF_LOG_FIELDS = [
  "fullName",
  "nickname",
  "position",
  "employmentType",
  "photo",
  "pin",
  "schedules",
] as const;

/**
 * PUT /api/staff/:id
 * Body: any subset of { fullName, nickname, position, employmentType,
 *                       photoUrl, pin, schedules }
 * Fields left out keep their current value; `pin` sent empty also
 * keeps the current PIN (the client never receives it, so it can't
 * resend it). When `schedules` is sent it REPLACES the whole Flexible
 * Schedule in one transaction — an empty array clears it. Past
 * AttendanceLog rows are untouched: each already stores its own
 * shift/status snapshot.
 */
export async function updateStaff(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (!ensureOwnAccount(req, res, id)) return;
    const existing = await prisma.staff.findUnique({
      where: { id },
      include: { schedules: true },
    });
    if (!existing) {
      return res.status(404).json({ message: "Staff member not found" });
    }

    const { fullName, nickname, position, employmentType, photoUrl, pin, schedules } =
      req.body ?? {};
    const data: Record<string, any> = {};

    if (fullName !== undefined) {
      if (typeof fullName !== "string" || !fullName.trim()) {
        return res.status(400).json({ message: "fullName cannot be empty" });
      }
      data.fullName = fullName.trim();
    }
    if (nickname !== undefined) {
      if (typeof nickname !== "string" || !nickname.trim()) {
        return res.status(400).json({ message: "nickname cannot be empty" });
      }
      data.nickname = nickname.trim();
    }
    // An empty string removes the photo (the UI then shows a
    // placeholder avatar). Only required when the account is created.
    if (photoUrl !== undefined) {
      if (typeof photoUrl !== "string") {
        return res.status(400).json({ message: "photoUrl must be a string" });
      }
      data.photoUrl = photoUrl;
    }
    if (position !== undefined) {
      if (!VALID_POSITIONS.includes(position)) {
        return res.status(400).json({
          message: `position must be one of ${VALID_POSITIONS.join(", ")}`,
        });
      }
      data.position = position;
    }
    if (employmentType !== undefined) {
      if (!VALID_EMPLOYMENT_TYPES.includes(employmentType)) {
        return res.status(400).json({
          message: `employmentType must be one of ${VALID_EMPLOYMENT_TYPES.join(", ")}`,
        });
      }
      data.employmentType = employmentType;
    }
    if (pin !== undefined && pin !== null && pin !== "") {
      if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
        return res.status(400).json({ message: "pin must be exactly 4 digits" });
      }
      if (pin !== existing.pin && (await isPinTaken(pin, id))) {
        return res
          .status(409)
          .json({ message: "This PIN is already used by another staff member." });
      }
      data.pin = pin;
    }

    const replaceSchedules = schedules !== undefined;
    if (replaceSchedules && !Array.isArray(schedules)) {
      return res.status(400).json({ message: "schedules must be an array" });
    }
    const scheduleRows = replaceSchedules ? sanitizeSchedules(schedules) : [];

    const updated = await prisma.$transaction(async (tx) => {
      if (replaceSchedules) {
        await tx.staffSchedule.deleteMany({ where: { staffId: id } });
      }
      return tx.staff.update({
        where: { id },
        data: {
          ...data,
          ...(replaceSchedules ? { schedules: { create: scheduleRows } } : {}),
        },
        include: { schedules: true },
      });
    });

    // Photo and PIN are logged only as "updated" markers, never their
    // values (a data URL is huge; the PIN is a secret).
    const snapshot = (s: typeof existing) => ({
      fullName: s.fullName,
      nickname: s.nickname,
      position: s.position,
      employmentType: s.employmentType,
      photo:
        s.photoUrl === existing.photoUrl ? "unchanged" : s.photoUrl ? "updated" : "removed",
      pin: s.pin === existing.pin ? "unchanged" : "updated",
      schedules: scheduleSignature(s.schedules),
    });
    await logActivity(prisma, {
      entityType: "Staff",
      entityId: updated.id,
      entityName: updated.nickname,
      action: "UPDATE",
      changes: diffFields(snapshot(existing), snapshot(updated), STAFF_LOG_FIELDS),
      actorName: req.actorName,
    }).catch((err) => console.error("updateStaff activity log error:", err));

    res.json(serializeStaff(updated));
  } catch (error) {
    console.error("updateStaff error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to update staff member",
    });
  }
}

/**
 * DELETE /api/staff/:id
 * Body: { pin }
 * A staff member deletes their OWN account, re-typing their PIN to
 * confirm. Their Flexible Schedule goes with it (cascade); their
 * attendance history stays, unlinked (staffId → null) but still
 * labelled by its staffName snapshot. If this was the last staff
 * member, the universal PIN "0000" becomes active again (see
 * authController).
 */
export async function deleteStaff(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (!ensureOwnAccount(req, res, id)) return;

    const existing = await prisma.staff.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: "Staff member not found" });
    }
    const pin = req.body?.pin;
    if (typeof pin !== "string" || pin !== existing.pin) {
      return res.status(400).json({ message: "Incorrect PIN." });
    }

    await prisma.staff.delete({ where: { id } });

    await logActivity(prisma, {
      entityType: "Staff",
      entityId: existing.id,
      entityName: existing.nickname,
      action: "DELETE",
      changes: diffFields(
        {
          fullName: existing.fullName,
          nickname: existing.nickname,
          position: existing.position,
          employmentType: existing.employmentType,
        },
        {},
        ["fullName", "nickname", "position", "employmentType"]
      ),
      actorName: req.actorName,
    }).catch((err) => console.error("deleteStaff activity log error:", err));

    res.json({ message: "Account deleted." });
  } catch (error) {
    console.error("deleteStaff error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to delete staff member",
    });
  }
}
