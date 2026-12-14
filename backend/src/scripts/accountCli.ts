/**
 * Developer-only account tool. There is deliberately no in-app back
 * door: the first OWNER and an owner's lost password are handled here,
 * by someone with database access.
 *
 *   npm run account:build          (compile once)
 *   node dist/scripts/accountCli.js create-owner <username> "<Nama Tampilan>" [staffId]
 *   node dist/scripts/accountCli.js reset-password <username>
 *   node dist/scripts/accountCli.js list
 *
 * Run node directly, not through `npm run … --`: on Windows npm mangles
 * arguments that contain spaces (it adds ^ characters).
 *
 * Both create-owner and reset-password print a TEMPORARY password once;
 * the user must change it at first login. Uses DATABASE_URL from .env —
 * check which database it points at before running.
 */
import "dotenv/config";
import prisma from "../prismaClient";
import {
  generateTemporaryPassword,
  hashPassword,
  normalizeUsername,
  validateUsername,
} from "../utils/password";
import { revokeAllSessions } from "../utils/session";

function fail(message: string): never {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function printTemporary(username: string, password: string) {
  console.log("\n  Username         : " + username);
  console.log("  Password sementara: " + password);
  console.log("\n  Berikan password ini langsung ke orangnya (jangan lewat grup).");
  console.log("  Saat pertama masuk, aplikasi akan meminta password baru.\n");
}

async function createOwner(rawUsername?: string, displayName?: string, staffId?: string) {
  const username = normalizeUsername(rawUsername);
  const problem = validateUsername(username);
  if (problem) fail(problem);
  if (!displayName?.trim()) fail('Isi nama tampilan, contoh: create-owner owner "Nama Owner"');
  if (await prisma.account.findUnique({ where: { username } })) {
    fail(`Username "${username}" sudah dipakai.`);
  }
  if (staffId) {
    const staff = await prisma.staff.findUnique({ where: { id: staffId }, include: { account: true } });
    if (!staff) fail(`Staf dengan id ${staffId} tidak ditemukan.`);
    if (staff.account) fail(`${staff.nickname} sudah punya akun (${staff.account.username}).`);
  }

  const temporaryPassword = generateTemporaryPassword();
  await prisma.account.create({
    data: {
      username,
      displayName: displayName.trim(),
      role: "OWNER",
      staffId: staffId || null,
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
    },
  });
  console.log(`\n✓ Akun OWNER "${username}" dibuat.`);
  printTemporary(username, temporaryPassword);
}

async function resetPassword(rawUsername?: string) {
  const username = normalizeUsername(rawUsername);
  const account = await prisma.account.findUnique({ where: { username } });
  if (!account) fail(`Username "${username}" tidak ditemukan.`);

  const temporaryPassword = generateTemporaryPassword();
  await prisma.account.update({
    where: { id: account.id },
    data: {
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
      failedAttempts: 0,
      lockedUntil: null,
      isActive: true,
      passwordChangedAt: new Date(),
    },
  });
  await revokeAllSessions(account.id);
  await prisma.authEvent.create({
    data: { type: "PASSWORD_RESET", accountId: account.id, username, actorName: "CLI (developer)" },
  });
  console.log(`\n✓ Password "${username}" direset, akun dibuka kembali, semua sesi diakhiri.`);
  printTemporary(username, temporaryPassword);
}

async function list() {
  const accounts = await prisma.account.findMany({ orderBy: { username: "asc" } });
  if (accounts.length === 0) {
    console.log("\nBelum ada akun. Jalankan: node dist/scripts/accountCli.js create-owner <username> \"<Nama>\"\n");
    return;
  }
  console.table(
    accounts.map((a) => ({
      username: a.username,
      nama: a.displayName,
      peran: a.role,
      aktif: a.isActive,
      wajibGantiPassword: a.mustChangePassword,
    }))
  );
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case "create-owner":
      return createOwner(args[0], args[1], args[2]);
    case "reset-password":
      return resetPassword(args[0]);
    case "list":
      return list();
    default:
      console.log(
        [
          "",
          "Pemakaian:",
          '  node dist/scripts/accountCli.js create-owner <username> "<Nama Tampilan>" [staffId]',
          "  node dist/scripts/accountCli.js reset-password <username>",
          "  node dist/scripts/accountCli.js list",
          "",
        ].join("\n")
      );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
