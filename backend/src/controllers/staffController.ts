import { Request, Response } from "express";
import prisma from "../prismaClient";
import { diffFields, logActivity } from "../utils/activityLog";
import { verifyPassword } from "../utils/password";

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
 * POST /api/staff — OWNER only (see staffRoutes.ts).
 * Body: { fullName, nickname, position, employmentType, photoUrl,
 *         schedules: [{ day, startTime, endTime }] }
 * The login for this person is a separate step: the owner creates an
 * account for them on the Pengguna page.
 */
export async function createStaff(req: Request, res: Response) {
  try {
    const { fullName, nickname, position, employmentType, photoUrl, schedules } = req.body;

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
    const scheduleRows = sanitizeSchedules(schedules);

    const staff = await prisma.staff.create({
      data: {
        fullName,
        nickname,
        position,
        employmentType,
        photoUrl: typeof photoUrl === "string" ? photoUrl : "",
        schedules: { create: scheduleRows },
      },
      include: { schedules: true },
    });

    await logActivity(prisma, {
      entityType: "Staff",
      entityId: staff.id,
      entityName: staff.nickname,
      action: "CREATE",
      changes: diffFields({}, staff, ["fullName", "nickname", "position", "employmentType"]),
      actorName: req.actorName,
    }).catch((err) => console.error("createStaff activity log error:", err));

    res.status(201).json(serializeStaff(staff));
  } catch (error) {
    console.error("createStaff error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create staff member",
    });
  }
}

/** A staff profile may be changed by the person it belongs to (the
 * logged-in account's linked staff — from the server session, not
 * anything the client sends) or by an OWNER. Sends a 403 and returns
 * false for anyone else. */
function ensureOwnOrOwner(req: Request, res: Response, staffId: string) {
  if (req.auth?.role === "OWNER" || req.auth?.staffId === staffId) return true;
  res.status(403).json({ message: "Anda hanya bisa mengubah profil Anda sendiri." });
  return false;
}

const STAFF_LOG_FIELDS = [
  "fullName",
  "nickname",
  "position",
  "employmentType",
  "photo",
  "schedules",
] as const;

/**
 * PUT /api/staff/:id — own profile, or any profile for an OWNER.
 * Body: any subset of { fullName, nickname, position, employmentType,
 *                       photoUrl, schedules }
 * Position and employment type are the owner's call: other users
 * changing them get a 403. Fields left out keep their current value.
 * When `schedules` is sent it REPLACES the whole Flexible
 * Schedule in one transaction — an empty array clears it. Past
 * AttendanceLog rows are untouched: each already stores its own
 * shift/status snapshot.
 */
export async function updateStaff(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (!ensureOwnOrOwner(req, res, id)) return;
    const existing = await prisma.staff.findUnique({
      where: { id },
      include: { schedules: true },
    });
    if (!existing) {
      return res.status(404).json({ message: "Staff member not found" });
    }

    const { fullName, nickname, position, employmentType, photoUrl, schedules } =
      req.body ?? {};

    const isOwner = req.auth?.role === "OWNER";
    if (
      !isOwner &&
      ((position !== undefined && position !== existing.position) ||
        (employmentType !== undefined && employmentType !== existing.employmentType))
    ) {
      return res
        .status(403)
        .json({ message: "Jabatan dan status kerja hanya bisa diubah oleh owner." });
    }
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

    // The photo is logged only as an "updated" marker, never its value
    // (a data URL is huge).
    const snapshot = (s: typeof existing) => ({
      fullName: s.fullName,
      nickname: s.nickname,
      position: s.position,
      employmentType: s.employmentType,
      photo:
        s.photoUrl === existing.photoUrl ? "unchanged" : s.photoUrl ? "updated" : "removed",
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
 * Body: { password }
 * The person themself, or an OWNER, deletes a staff profile, re-typing
 * THEIR OWN login password to confirm. The Flexible Schedule and the
 * linked login account go with it (cascade); attendance history stays,
 * unlinked (staffId → null) but still labelled by its staffName
 * snapshot. Refused if it would remove the last active OWNER login.
 */
export async function deleteStaff(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (!ensureOwnOrOwner(req, res, id)) return;

    const existing = await prisma.staff.findUnique({ where: { id }, include: { account: true } });
    if (!existing) {
      return res.status(404).json({ message: "Staff member not found" });
    }

    const actingAccount = await prisma.account.findUnique({ where: { id: req.auth!.accountId } });
    const password = req.body?.password;
    if (
      !actingAccount ||
      typeof password !== "string" ||
      !(await verifyPassword(password, actingAccount.passwordHash))
    ) {
      return res.status(400).json({ message: "Password salah. Ketik password akun Anda untuk konfirmasi." });
    }

    const linked = existing.account;
    if (linked && linked.role === "OWNER" && linked.isActive) {
      const otherOwners = await prisma.account.count({
        where: { role: "OWNER", isActive: true, NOT: { id: linked.id } },
      });
      if (otherOwners === 0) {
        return res.status(400).json({
          message: "Ini satu-satunya OWNER aktif. Buat OWNER lain dulu sebelum menghapus.",
        });
      }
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
