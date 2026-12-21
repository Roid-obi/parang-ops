import { Request, Response } from "express";
import { AuthEventType } from "@prisma/client";
import prisma from "../prismaClient";
import {
  getDummyHash,
  hashPassword,
  normalizeUsername,
  validateNewPassword,
  verifyPassword,
} from "../utils/password";
import {
  clientIp,
  clientUserAgent,
  createSession,
  IP_WINDOW_MS,
  LOCK_MS,
  MAX_FAILED_ATTEMPTS,
  MAX_FAILED_PER_IP,
  revokeAllSessions,
  SESSION_IDLE_MS,
  SESSION_MAX_MS,
} from "../utils/session";

/** The same message for "no such username" and "wrong password", so the
 * login form can't be used to find out which usernames exist. */
const WRONG_CREDENTIALS = "Username atau password salah.";

export async function recordAuthEvent(
  req: Request,
  type: AuthEventType,
  data: { accountId?: string | null; username: string; actorName?: string | null }
) {
  await prisma.authEvent
    .create({
      data: {
        type,
        accountId: data.accountId ?? null,
        username: data.username,
        actorName: data.actorName ?? null,
        ip: clientIp(req),
        userAgent: clientUserAgent(req),
      },
    })
    .catch((err) => console.error("recordAuthEvent error:", err));
}

/** What the frontend needs to know about the logged-in account. Never
 * includes the password hash. */
export async function loadMe(accountId: string) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    include: {
      staff: { select: { id: true, nickname: true, fullName: true, photoUrl: true, position: true } },
    },
  });
  if (!account) return null;
  return {
    accountId: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    tasks: account.tasks,
    mustChangePassword: account.mustChangePassword,
    staff: account.staff,
    session: { idleMinutes: SESSION_IDLE_MS / 60000, maxHours: SESSION_MAX_MS / 3600000 },
  };
}

/**
 * POST /api/auth/login
 * Body: { username, password }
 * Returns { token, user }. The token goes in `Authorization: Bearer …`
 * on every later request.
 */
export async function login(req: Request, res: Response) {
  try {
    const username = normalizeUsername(req.body?.username);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!username || !password) {
      return res.status(400).json({ message: "Isi username dan password." });
    }

    // Per-IP limit across all usernames.
    const ip = clientIp(req);
    if (ip) {
      const recentFailures = await prisma.authEvent.count({
        where: {
          ip,
          type: "LOGIN_FAILED",
          createdAt: { gte: new Date(Date.now() - IP_WINDOW_MS) },
        },
      });
      if (recentFailures >= MAX_FAILED_PER_IP) {
        return res.status(429).json({
          message: "Terlalu banyak percobaan gagal dari perangkat ini. Coba lagi 15 menit lagi.",
        });
      }
    }

    const account = await prisma.account.findUnique({ where: { username } });

    if (!account) {
      await verifyPassword(password, await getDummyHash());
      await recordAuthEvent(req, "LOGIN_FAILED", { username });
      return res.status(401).json({ message: WRONG_CREDENTIALS });
    }

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((account.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(423).json({
        message: `Akun dikunci sementara karena salah password ${MAX_FAILED_ATTEMPTS} kali. Coba lagi ${minutes} menit lagi, atau minta owner mereset password.`,
      });
    }

    const ok = await verifyPassword(password, account.passwordHash);
    if (!ok) {
      const failedAttempts = account.failedAttempts + 1;
      const lock = failedAttempts >= MAX_FAILED_ATTEMPTS;
      await prisma.account.update({
        where: { id: account.id },
        data: {
          failedAttempts: lock ? 0 : failedAttempts,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MS) : account.lockedUntil,
        },
      });
      await recordAuthEvent(req, "LOGIN_FAILED", { accountId: account.id, username });
      if (lock) {
        await recordAuthEvent(req, "ACCOUNT_LOCKED", { accountId: account.id, username });
        return res.status(423).json({
          message: `Salah password ${MAX_FAILED_ATTEMPTS} kali. Akun dikunci 15 menit.`,
        });
      }
      return res.status(401).json({ message: WRONG_CREDENTIALS });
    }

    // Checked only after the password, so a wrong guess can't tell
    // whether the account exists but is disabled.
    if (!account.isActive) {
      return res.status(403).json({ message: "Akun ini sudah dinonaktifkan. Hubungi owner." });
    }

    await prisma.account.update({
      where: { id: account.id },
      data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    const token = await createSession(account.id, req);
    await recordAuthEvent(req, "LOGIN_SUCCESS", { accountId: account.id, username });

    res.json({ token, user: await loadMe(account.id) });
  } catch (error) {
    console.error("login error:", error);
    res.status(500).json({ message: "Gagal masuk. Coba lagi sebentar." });
  }
}

/** POST /api/auth/logout — ends this device's session only. */
export async function logout(req: Request, res: Response) {
  try {
    const auth = req.auth!;
    await prisma.session.update({ where: { id: auth.sessionId }, data: { revokedAt: new Date() } });
    await recordAuthEvent(req, "LOGOUT", { accountId: auth.accountId, username: auth.username });
    res.json({ message: "Berhasil keluar." });
  } catch (error) {
    console.error("logout error:", error);
    res.status(500).json({ message: "Gagal keluar." });
  }
}

/** GET /api/auth/me — also serves as the activity heartbeat. */
export async function me(req: Request, res: Response) {
  try {
    const user = await loadMe(req.auth!.accountId);
    if (!user) return res.status(401).json({ message: "Sesi sudah berakhir." });
    res.json({ user });
  } catch (error) {
    console.error("me error:", error);
    res.status(500).json({ message: "Gagal memuat akun." });
  }
}

/**
 * POST /api/auth/change-password
 * Body: { currentPassword, newPassword }
 * Ends every OTHER session of this account, keeps this one.
 */
export async function changePassword(req: Request, res: Response) {
  try {
    const auth = req.auth!;
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;

    const account = await prisma.account.findUnique({ where: { id: auth.accountId } });
    if (!account) return res.status(401).json({ message: "Sesi sudah berakhir." });

    if (typeof currentPassword !== "string" || !(await verifyPassword(currentPassword, account.passwordHash))) {
      return res.status(400).json({ message: "Password saat ini salah." });
    }
    const problem = validateNewPassword(newPassword, account.username);
    if (problem) return res.status(400).json({ message: problem });
    if (newPassword === currentPassword) {
      return res.status(400).json({ message: "Password baru harus berbeda dari password saat ini." });
    }

    await prisma.account.update({
      where: { id: account.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    await revokeAllSessions(account.id, auth.sessionId);
    await recordAuthEvent(req, "PASSWORD_CHANGED", {
      accountId: account.id,
      username: account.username,
      actorName: req.actorName,
    });

    res.json({ user: await loadMe(account.id) });
  } catch (error) {
    console.error("changePassword error:", error);
    res.status(500).json({ message: "Gagal mengganti password." });
  }
}
