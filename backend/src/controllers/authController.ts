import { Request, Response } from "express";
import prisma from "../prismaClient";

const PIN_PATTERN = /^\d{4}$/;

/** Used only when the Staff table is completely empty — there's no
 * real PIN to check against yet, so this lets whoever set up the
 * device get in to add the first staff member. It stops applying the
 * moment any staff exists (see verifyPin below), which is what makes
 * it "reset" itself rather than needing to be manually rotated out. */
const UNIVERSAL_PIN = "0000";

function serializeUnlockedStaff(staff: { id: string; nickname: string; fullName: string; photoUrl: string }) {
  return {
    id: staff.id,
    nickname: staff.nickname,
    fullName: staff.fullName,
    photoUrl: staff.photoUrl,
  };
}

/**
 * GET /api/auth/status
 * Tells the frontend whether any staff exist yet — PinGate uses this
 * to show a hint about the universal PIN when the team list is still
 * empty, since there'd be no other way to know it's "0000" otherwise.
 */
export async function getAuthStatus(req: Request, res: Response) {
  try {
    const count = await prisma.staff.count();
    res.json({ hasAnyStaff: count > 0 });
  } catch (error) {
    console.error("getAuthStatus error:", error);
    res.status(500).json({ message: "Failed to check auth status." });
  }
}

/**
 * POST /api/auth/verify-pin
 * Body: { pin }
 * The app-wide security gate — reuses the SAME 4-digit PIN already
 * collected for every staff member (Add Staff) and used to confirm
 * clock-in/out (attendanceController's verifyStaffPin), rather than
 * maintaining a second PIN just for this. Works like an ATM PIN pad:
 * there's no separate "who are you" step first — the digits
 * themselves are matched against every staff member's own PIN, and
 * whoever matches becomes the unlocked identity for the session. When
 * the team list is completely empty, the universal PIN above is
 * accepted instead, since there's nobody's PIN to check yet.
 */
export async function verifyPin(req: Request, res: Response) {
  try {
    const { pin } = req.body;
    if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) {
      return res.status(400).json({ message: "PIN must be exactly 4 digits." });
    }

    const allStaff = await prisma.staff.findMany({
      select: { id: true, nickname: true, fullName: true, photoUrl: true, pin: true },
    });

    if (allStaff.length === 0) {
      if (pin === UNIVERSAL_PIN) {
        return res.json({
          staff: { id: "universal", nickname: "Team", fullName: "Parang Ops Team", photoUrl: "" },
        });
      }
      return res.status(401).json({ message: "Incorrect PIN." });
    }

    const match = allStaff.find((s) => s.pin === pin);
    if (match) {
      return res.json({ staff: serializeUnlockedStaff(match) });
    }

    res.status(401).json({ message: "Incorrect PIN." });
  } catch (error) {
    console.error("verifyPin error:", error);
    res.status(500).json({ message: "Failed to verify PIN." });
  }
}
