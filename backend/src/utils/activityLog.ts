import { Prisma, ActivityAction } from "@prisma/client";
import prisma from "../prismaClient";

type Db = Prisma.TransactionClient | typeof prisma;

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

/**
 * Compares `before`/`after` across `fields` and returns only the ones
 * that actually differ — the single mechanism behind every ActivityLog
 * row's `changes` column, for all three actions uniformly:
 *   CREATE = diffFields({}, created, fields)   → every field "— → value"
 *   DELETE = diffFields(existing, {}, fields)  → every field "value → —"
 *   UPDATE = diffFields(before, after, fields) → only what changed
 * Dates are compared by value (not reference) so re-saving the same
 * date doesn't register as a change.
 */
export function diffFields<T extends Record<string, any>>(
  before: Partial<T>,
  after: Partial<T>,
  fields: readonly (keyof T & string)[]
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of fields) {
    const from: any = before[field] ?? null;
    const to: any = after[field] ?? null;
    const same =
      from instanceof Date || to instanceof Date
        ? new Date(from).getTime() === new Date(to).getTime()
        : from === to;
    if (!same) changes.push({ field, from, to });
  }
  return changes;
}

export interface LogActivityParams {
  entityType: string;
  entityId: string;
  entityName?: string | null;
  action: ActivityAction;
  changes?: FieldChange[];
  actorName?: string;
}

/**
 * Writes one ActivityLog row. Pass the transaction client (`tx`) when
 * called from inside an existing `prisma.$transaction` for an atomic
 * write; otherwise pass the shared `prisma` singleton for a best-effort
 * write right after the mutation — see the Activity Log plan for why
 * this app doesn't wrap every handler in a transaction just for this.
 * Silently skips an UPDATE with an empty diff (nothing actually
 * changed) rather than logging a useless row.
 */
export async function logActivity(db: Db, params: LogActivityParams) {
  if (params.action === "UPDATE" && params.changes && params.changes.length === 0) {
    return;
  }

  await db.activityLog.create({
    data: {
      entityType: params.entityType,
      entityId: params.entityId,
      entityName: params.entityName ?? null,
      action: params.action,
      changes: params.changes && params.changes.length ? (params.changes as any) : undefined,
      actorName: params.actorName?.trim() || "Unknown Staff",
    },
  });
}
