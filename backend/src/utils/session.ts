import { createHash, randomBytes } from "crypto";
import { Request } from "express";
import prisma from "../prismaClient";

/** Agreed rules (owner decision, Dec 2026): a session locks after 15
 * minutes without activity and ends after 12 hours regardless. */
export const SESSION_IDLE_MS = 15 * 60 * 1000;
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;
/** lastSeenAt is only written when older than this, so normal browsing
 * doesn't cost one database write per request. */
export const SESSION_TOUCH_MS = 60 * 1000;

/** 5 wrong passwords lock the account for 15 minutes. */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60 * 1000;
/** Across all usernames, one IP gets this many failures per window
 * before it must wait — stops guessing many usernames from one place. */
export const MAX_FAILED_PER_IP = 20;
export const IP_WINDOW_MS = 15 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(accountId: string, req: Request) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      accountId,
      lastSeenAt: new Date(now),
      expiresAt: new Date(now + SESSION_MAX_MS),
      userAgent: clientUserAgent(req),
      ip: clientIp(req),
    },
  });
  return token;
}

/** Ends every open session of an account — used on logout-everywhere,
 * password change/reset, role change and deactivation, so the change
 * applies immediately. */
export async function revokeAllSessions(accountId: string, exceptSessionId?: string) {
  await prisma.session.updateMany({
    where: {
      accountId,
      revokedAt: null,
      ...(exceptSessionId ? { NOT: { id: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}

export function clientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || req.socket?.remoteAddress || null;
}

export function clientUserAgent(req: Request): string | null {
  const ua = req.headers["user-agent"];
  return typeof ua === "string" ? ua.slice(0, 300) : null;
}
