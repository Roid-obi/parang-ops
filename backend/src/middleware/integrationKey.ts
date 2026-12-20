import { createHash, timingSafeEqual } from "crypto";
import { NextFunction, Request, Response } from "express";

/** Keys shorter than this are treated as not set: a short key can be guessed. */
export const MIN_INTEGRATION_KEY_LENGTH = 32;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Compares in constant time, so the answer time gives nothing away. */
export function keysMatch(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Server-to-server access for Kopi Parang Keuangan, in place of a login.
 * The caller sends `X-Integration-Key: <INTEGRATION_KEY>`. Without the
 * variable set, the integration is off and every request is refused.
 */
export function requireIntegrationKey(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.INTEGRATION_KEY ?? "";
  if (expected.length < MIN_INTEGRATION_KEY_LENGTH) {
    return res.status(503).json({ message: "Integrasi dengan Keuangan belum diaktifkan di Parang-ops." });
  }
  const given = req.get("X-Integration-Key");
  if (!given || !keysMatch(given, expected)) {
    return res.status(401).json({ message: "Kunci integrasi salah." });
  }
  next();
}
