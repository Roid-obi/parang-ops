import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";

/** Any constant works, as long as every stock write uses the same one. */
const STOCK_LOCK_KEY = 20270101;

/**
 * Runs `work` in a transaction that no other stock change can overlap.
 *
 * Stock is read, recalculated and written back, so two changes at the same
 * moment would both start from the same number and the last one would erase
 * the other. The lock makes the second wait until the first is saved. It is
 * released by the database when the transaction ends, also after an error,
 * and is safe behind a transaction-mode pooler (Supabase).
 *
 * Read every stock figure `work` depends on INSIDE it, through `tx`.
 */
export function stockTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { maxWait?: number; timeout?: number }
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${STOCK_LOCK_KEY}::bigint)`;
    return work(tx);
  }, options);
}
