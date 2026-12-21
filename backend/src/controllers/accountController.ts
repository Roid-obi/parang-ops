import { Request, Response } from "express";
import { AccountRole, AccountTask, Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import {
  generateTemporaryPassword,
  hashPassword,
  normalizeUsername,
  validateUsername,
} from "../utils/password";
import { revokeAllSessions, SESSION_IDLE_MS } from "../utils/session";
import { diffFields, logActivity } from "../utils/activityLog";
import { recordAuthEvent } from "./authController";

/**
 * The "Pengguna" page — OWNER only (enforced in accountRoutes.ts).
 * Accounts are never self-registered: the owner creates each one with a
 * temporary password, and the staff member must change it on first
 * login. Accounts are deactivated rather than deleted, so their login
 * history keeps a name attached.
 */

const ROLES: AccountRole[] = ["OWNER", "ADMIN", "OPS"];
const TASKS = Object.values(AccountTask);
const ACCOUNT_LOG_FIELDS = ["username", "displayName", "role", "tasks", "staffId", "isActive"] as const;

const accountInclude = {
  staff: { select: { id: true, nickname: true, fullName: true, position: true, photoUrl: true } },
  sessions: {
    where: { revokedAt: null },
    select: { lastSeenAt: true, expiresAt: true },
  },
} satisfies Prisma.AccountInclude;

type AccountWithRelations = Prisma.AccountGetPayload<{ include: typeof accountInclude }>;

function serializeAccount(account: AccountWithRelations) {
  const now = Date.now();
  const activeSessions = account.sessions.filter(
    (s) => s.expiresAt.getTime() > now && now - s.lastSeenAt.getTime() <= SESSION_IDLE_MS
  ).length;
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    tasks: account.tasks,
    isActive: account.isActive,
    mustChangePassword: account.mustChangePassword,
    lockedUntil:
      account.lockedUntil && account.lockedUntil.getTime() > now
        ? account.lockedUntil.toISOString()
        : null,
    lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
    createdAt: account.createdAt.toISOString(),
    activeSessions,
    staff: account.staff,
  };
}

function parseRole(raw: unknown): AccountRole | null {
  return typeof raw === "string" && (ROLES as string[]).includes(raw) ? (raw as AccountRole) : null;
}

function parseTasks(raw: unknown): AccountTask[] {
  return Array.isArray(raw) ? TASKS.filter((task) => raw.includes(task)) : [];
}

/** diffFields compares by value, so tasks are logged as one text. */
const withTaskText = <T extends { tasks: AccountTask[] }>(account: T) => ({
  ...account,
  tasks: account.tasks.join(", "),
});

/** True when this change would leave the app with no active OWNER —
 * nobody could manage accounts anymore. */
async function wouldRemoveLastOwner(accountId: string, nextRole: AccountRole, nextActive: boolean) {
  if (nextRole === "OWNER" && nextActive) return false;
  const otherOwners = await prisma.account.count({
    where: { role: "OWNER", isActive: true, NOT: { id: accountId } },
  });
  return otherOwners === 0;
}

/** GET /api/accounts — every account plus the staff that don't have one yet. */
export async function listAccounts(_req: Request, res: Response) {
  try {
    const [accounts, staffWithoutAccount] = await Promise.all([
      prisma.account.findMany({ include: accountInclude, orderBy: [{ isActive: "desc" }, { username: "asc" }] }),
      prisma.staff.findMany({
        where: { account: null },
        select: { id: true, nickname: true, fullName: true, position: true },
        orderBy: { nickname: "asc" },
      }),
    ]);
    res.json({ items: accounts.map(serializeAccount), staffWithoutAccount });
  } catch (error) {
    console.error("listAccounts error:", error);
    res.status(500).json({ message: "Gagal memuat daftar pengguna." });
  }
}

/**
 * POST /api/accounts
 * Body: { username, role, staffId?, displayName? }
 * Returns { account, temporaryPassword } — the only time the temporary
 * password is ever shown.
 */
export async function createAccount(req: Request, res: Response) {
  try {
    const username = normalizeUsername(req.body?.username);
    const usernameProblem = validateUsername(username);
    if (usernameProblem) return res.status(400).json({ message: usernameProblem });

    const role = parseRole(req.body?.role);
    if (!role) return res.status(400).json({ message: "Pilih peran: OWNER, ADMIN, atau OPS." });

    const staffId = typeof req.body?.staffId === "string" && req.body.staffId ? req.body.staffId : null;
    let displayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";

    if (staffId) {
      const staff = await prisma.staff.findUnique({ where: { id: staffId }, include: { account: true } });
      if (!staff) return res.status(400).json({ message: "Data staf tidak ditemukan." });
      if (staff.account) {
        return res.status(400).json({ message: `${staff.nickname} sudah punya akun (${staff.account.username}).` });
      }
      if (!displayName) displayName = staff.fullName;
    }
    if (!displayName) return res.status(400).json({ message: "Isi nama tampilan." });

    if (await prisma.account.findUnique({ where: { username } })) {
      return res.status(400).json({ message: `Username "${username}" sudah dipakai. Pilih yang lain.` });
    }

    const temporaryPassword = generateTemporaryPassword();
    const account = await prisma.account.create({
      data: {
        username,
        displayName,
        role,
        tasks: parseTasks(req.body?.tasks),
        staffId,
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: true,
      },
      include: accountInclude,
    });

    await logActivity(prisma, {
      entityType: "Account",
      entityId: account.id,
      entityName: account.username,
      action: "CREATE",
      changes: diffFields({}, withTaskText(account), ACCOUNT_LOG_FIELDS),
      actorName: req.actorName,
    }).catch((err) => console.error("createAccount activity log error:", err));

    res.status(201).json({ account: serializeAccount(account), temporaryPassword });
  } catch (error) {
    console.error("createAccount error:", error);
    res.status(500).json({ message: "Gagal membuat akun." });
  }
}

/**
 * PUT /api/accounts/:id
 * Body: any of { username, displayName, role, staffId, isActive }
 * Deactivating ends every session at once.
 */
export async function updateAccount(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ message: "Akun tidak ditemukan." });

    const data: Prisma.AccountUncheckedUpdateInput = {};
    const body = req.body ?? {};

    if (body.username !== undefined) {
      const username = normalizeUsername(body.username);
      const problem = validateUsername(username);
      if (problem) return res.status(400).json({ message: problem });
      if (username !== existing.username) {
        if (await prisma.account.findUnique({ where: { username } })) {
          return res.status(400).json({ message: `Username "${username}" sudah dipakai. Pilih yang lain.` });
        }
        data.username = username;
      }
    }

    if (body.displayName !== undefined) {
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      if (!displayName) return res.status(400).json({ message: "Nama tampilan tidak boleh kosong." });
      data.displayName = displayName;
    }

    let nextRole = existing.role;
    if (body.role !== undefined) {
      const role = parseRole(body.role);
      if (!role) return res.status(400).json({ message: "Pilih peran: OWNER, ADMIN, atau OPS." });
      nextRole = role;
      data.role = role;
    }

    if (body.tasks !== undefined) data.tasks = parseTasks(body.tasks);

    let nextActive = existing.isActive;
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") return res.status(400).json({ message: "Status aktif tidak valid." });
      nextActive = body.isActive;
      data.isActive = body.isActive;
    }

    if ((nextRole !== existing.role || nextActive !== existing.isActive) && existing.role === "OWNER") {
      if (await wouldRemoveLastOwner(id, nextRole, nextActive)) {
        return res.status(400).json({
          message: "Harus ada minimal satu OWNER aktif. Buat atau aktifkan OWNER lain dulu.",
        });
      }
    }

    if (body.staffId !== undefined) {
      const staffId = typeof body.staffId === "string" && body.staffId ? body.staffId : null;
      if (staffId && staffId !== existing.staffId) {
        const staff = await prisma.staff.findUnique({ where: { id: staffId }, include: { account: true } });
        if (!staff) return res.status(400).json({ message: "Data staf tidak ditemukan." });
        if (staff.account && staff.account.id !== id) {
          return res.status(400).json({ message: `${staff.nickname} sudah punya akun (${staff.account.username}).` });
        }
      }
      data.staffId = staffId;
    }

    const updated = await prisma.account.update({ where: { id }, data, include: accountInclude });

    if (!nextActive && existing.isActive) {
      await revokeAllSessions(id);
      await recordAuthEvent(req, "SESSIONS_REVOKED", {
        accountId: id,
        username: updated.username,
        actorName: req.actorName,
      });
    }

    await logActivity(prisma, {
      entityType: "Account",
      entityId: id,
      entityName: updated.username,
      action: "UPDATE",
      changes: diffFields(withTaskText(existing), withTaskText(updated), ACCOUNT_LOG_FIELDS),
      actorName: req.actorName,
    }).catch((err) => console.error("updateAccount activity log error:", err));

    res.json({ account: serializeAccount(updated) });
  } catch (error) {
    console.error("updateAccount error:", error);
    res.status(500).json({ message: "Gagal menyimpan akun." });
  }
}

/**
 * POST /api/accounts/:id/reset-password
 * New temporary password, unlocks the account, ends every session.
 * Returns { temporaryPassword } — shown once.
 */
export async function resetAccountPassword(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ message: "Akun tidak ditemukan." });

    const temporaryPassword = generateTemporaryPassword();
    await prisma.account.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: true,
        failedAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: new Date(),
      },
    });
    await revokeAllSessions(id);
    await recordAuthEvent(req, "PASSWORD_RESET", {
      accountId: id,
      username: existing.username,
      actorName: req.actorName,
    });

    res.json({ temporaryPassword });
  } catch (error) {
    console.error("resetAccountPassword error:", error);
    res.status(500).json({ message: "Gagal mereset password." });
  }
}

/** POST /api/accounts/:id/revoke-sessions — logs the account out everywhere. */
export async function revokeAccountSessions(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ message: "Akun tidak ditemukan." });

    await revokeAllSessions(id);
    await recordAuthEvent(req, "SESSIONS_REVOKED", {
      accountId: id,
      username: existing.username,
      actorName: req.actorName,
    });
    res.json({ message: "Semua sesi akun ini sudah diakhiri." });
  } catch (error) {
    console.error("revokeAccountSessions error:", error);
    res.status(500).json({ message: "Gagal mengakhiri sesi." });
  }
}

/** GET /api/accounts/auth-events?limit=50 — recent login history. */
export async function listAuthEvents(req: Request, res: Response) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const events = await prisma.authEvent.findMany({ orderBy: { createdAt: "desc" }, take: limit });
    res.json({
      items: events.map((e) => ({
        id: e.id,
        type: e.type,
        username: e.username,
        actorName: e.actorName,
        ip: e.ip,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("listAuthEvents error:", error);
    res.status(500).json({ message: "Gagal memuat riwayat login." });
  }
}
