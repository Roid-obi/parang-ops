/**
 * Runs a command against the TEST database from .env.test.
 *
 *   node scripts/with-test-env.js dev | status | migrate | studio
 *   node scripts/with-test-env.js account <accountCli arguments>
 *
 * Variables set here win over .env: neither dotenv nor the Prisma CLI
 * overrides a variable that already exists. Refuses to run when
 * .env.test is incomplete or points at the same database as .env.
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const dotenv = require("dotenv");

const root = path.join(__dirname, "..");
const bin = (...parts) => path.join(root, "node_modules", ...parts);
const prismaCli = bin("prisma", "build", "index.js");

const COMMANDS = {
  dev: [bin("ts-node-dev", "lib", "bin.js"), "--respawn", "--transpile-only", "src/server.ts"],
  status: [prismaCli, "migrate", "status"],
  // "deploy" only applies pending migrations; it never resets the database.
  migrate: [prismaCli, "migrate", "deploy"],
  studio: [prismaCli, "studio"],
  account: [path.join(root, "dist", "scripts", "accountCli.js")],
};

function fail(message) {
  console.error(`\n[test-db] ${message}\n`);
  process.exit(1);
}

function readEnv(file) {
  const full = path.join(root, file);
  return fs.existsSync(full) ? dotenv.parse(fs.readFileSync(full)) : null;
}

/** Identifies a database regardless of pooler port or query options. */
function databaseId(url) {
  try {
    const u = new URL(url);
    return `${decodeURIComponent(u.username)}@${u.hostname}${u.pathname}`;
  } catch {
    return fail("URL database tidak valid. Periksa .env dan .env.test.");
  }
}

const [name, ...args] = process.argv.slice(2);
const command = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : null;
if (!command) fail(`Perintah tidak dikenal. Pilihan: ${Object.keys(COMMANDS).join(", ")}`);

const testEnv = readEnv(".env.test");
if (!testEnv) fail("File .env.test belum ada. Salin dari .env.test.example.");
if (!testEnv.DATABASE_URL || !testEnv.DIRECT_URL) {
  fail(".env.test harus berisi DATABASE_URL dan DIRECT_URL.");
}

const testId = databaseId(testEnv.DATABASE_URL);
if (databaseId(testEnv.DIRECT_URL) !== testId) {
  fail("DATABASE_URL dan DIRECT_URL di .env.test menunjuk database yang berbeda. Dibatalkan.");
}
const mainEnv = readEnv(".env") ?? {};
for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  if (mainEnv[key] && databaseId(mainEnv[key]) === testId) {
    fail(`.env.test menunjuk database yang sama dengan ${key} di .env. Dibatalkan.`);
  }
}

console.log(`[test-db] Memakai database TEST: ${testId}`);
spawn(process.execPath, [...command, ...args], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, ...testEnv },
}).on("exit", (code) => process.exit(code ?? 1));
