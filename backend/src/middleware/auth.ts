import { Request, Response, NextFunction } from "express";
import { AccountRole, AccountTask } from "@prisma/client";
import prisma from "../prismaClient";
import { hashToken, SESSION_IDLE_MS, SESSION_TOUCH_MS } from "../utils/session";

export interface AuthContext {
  accountId: string;
  sessionId: string;
  username: string;
  displayName: string;
  role: AccountRole;
  tasks: AccountTask[];
  staffId: string | null;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** The logged-in account, set by requireAuth. */
      auth?: AuthContext;
      /** Who is acting, for ActivityLog and "recorded by" fields — taken
       * from the server-side session (never from a client header). */
      actorName?: string;
      /** The acting account's linked Staff id, when it has one. */
      actorId?: string;
    }
  }
}

function unauthorized(res: Response, code: string, message: string) {
  return res.status(401).json({ code, message });
}

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/**
 * Every /api route except login goes through this. No valid session →
 * 401. Checks, in order: token present, session exists and isn't
 * revoked, not past its 12-hour limit, not idle for 15 minutes, account
 * still active.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = bearerToken(req);
    if (!token) return unauthorized(res, "NOT_LOGGED_IN", "Silakan masuk terlebih dahulu.");

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        account: {
          include: { staff: { select: { id: true, fullName: true } } },
        },
      },
    });

    const now = Date.now();
    if (!session || session.revokedAt) {
      return unauthorized(res, "SESSION_ENDED", "Sesi sudah berakhir. Silakan masuk lagi.");
    }
    if (session.expiresAt.getTime() <= now) {
      return unauthorized(res, "SESSION_EXPIRED", "Sesi sudah 12 jam. Silakan masuk lagi.");
    }
    if (now - session.lastSeenAt.getTime() > SESSION_IDLE_MS) {
      await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date(now) } });
      return unauthorized(
        res,
        "SESSION_IDLE",
        "Aplikasi terkunci karena tidak dipakai 15 menit. Silakan masuk lagi."
      );
    }

    const { account } = session;
    if (!account.isActive) {
      return unauthorized(res, "ACCOUNT_INACTIVE", "Akun ini sudah dinonaktifkan. Hubungi owner.");
    }

    if (now - session.lastSeenAt.getTime() > SESSION_TOUCH_MS) {
      await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
    }

    req.auth = {
      accountId: account.id,
      sessionId: session.id,
      username: account.username,
      displayName: account.displayName,
      role: account.role,
      tasks: account.tasks,
      staffId: account.staffId,
      mustChangePassword: account.mustChangePassword,
    };
    req.actorName = account.staff?.fullName ?? account.displayName;
    req.actorId = account.staffId ?? undefined;
    next();
  } catch (error) {
    console.error("requireAuth error:", error);
    res.status(500).json({ message: "Gagal memeriksa sesi." });
  }
}

/** After requireAuth: an account still on a temporary password may only
 * reach the auth routes (to change it), nothing else. */
export function requirePasswordChanged(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.mustChangePassword) {
    return res.status(403).json({
      code: "PASSWORD_CHANGE_REQUIRED",
      message: "Ganti password sementara Anda terlebih dahulu.",
    });
  }
  next();
}

/** After requireAuth: everyone may read, only the listed roles may change.
 * `/reset` empties a whole list, so it is for the owner alone. */
export function restrictWrites(...roles: AccountRole[]) {
  const forRoles = requireRole(...roles);
  const forOwner = requireRole("OWNER");
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD") return next();
    return (/^\/reset\/?$/i.test(req.path) ? forOwner : forRoles)(req, res, next);
  };
}

/** After requireAuth: only the listed roles pass; everyone else gets 403. */
export function requireRole(...roles: AccountRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: "Akun Anda tidak punya akses ke bagian ini.",
      });
    }
    next();
  };
}
