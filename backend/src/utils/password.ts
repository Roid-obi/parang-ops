import { randomBytes, scrypt as scryptCb, timingSafeEqual, ScryptOptions } from "crypto";

/**
 * Password hashing with Node's built-in scrypt — no native dependency,
 * so it builds the same on Windows, Linux and Vercel.
 *
 * Stored format: `scrypt$N$r$p$saltB64$hashB64`. The parameters travel
 * with the hash, so they can be raised later without breaking old ones.
 */

const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  const key = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A fixed hash to check against when the username doesn't exist, so a
 * wrong username takes as long as a wrong password and response time
 * doesn't reveal which usernames exist. */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "87654321",
  "11111111",
  "00000000",
  "password",
  "password1",
  "password123",
  "qwerty123",
  "qwertyuiop",
  "iloveyou",
  "parang123",
  "kopiparang",
  "parangops",
  "admin123",
  "bismillah",
]);

/** Returns a friendly Indonesian message describing what is wrong, or
 * null when the password is acceptable. */
export function validateNewPassword(password: unknown, username?: string): string | null {
  if (typeof password !== "string") return "Password wajib diisi.";
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    return "Password ini terlalu mudah ditebak. Pilih yang lain.";
  }
  if (/^(.)\1+$/.test(password)) {
    return "Password tidak boleh satu karakter yang diulang.";
  }
  if (username && lower === username.toLowerCase()) {
    return "Password tidak boleh sama dengan username.";
  }
  return null;
}

/** Readable temporary password for new accounts and resets, e.g.
 * "kopi-7Hq2-mZ9t". Avoids look-alike characters (0/O, 1/l/I). */
export function generateTemporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 3) out += "-";
  }
  return `kopi-${out}`;
}

/* ------------------------------------------------------------------ */
/* Username                                                            */
/* ------------------------------------------------------------------ */

const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsername(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function validateUsername(username: string): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return "Username 3–30 karakter, hanya huruf, angka, titik (.), garis bawah (_) atau tanda hubung (-), tanpa spasi.";
  }
  return null;
}
