import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { logActivity, diffFields } from "../utils/activityLog";

/**
 * Preparation Log batches — manually-defined, per-month groupings that
 * replace the old hard-coded "Batch 1–4 (Week 1–4)" buttons. See the
 * PrepBatch model for the rules: numbering restarts at 1 every month,
 * date ranges are free (may overlap), and a batch with logs can't be
 * deleted.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" → a UTC-midnight Date, which is what a Postgres DATE
 * column round-trips as — so no timezone can shift the day. */
function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== "string" || !DATE_RE.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toDateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}

function parseYearMonth(yearRaw: unknown, monthRaw: unknown) {
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

function serializeBatch(
  b: Prisma.PrepBatchGetPayload<{ include: { logs: { select: { preparedIngredientId: true } } } }>
) {
  return {
    id: b.id,
    year: b.year,
    month: b.month,
    batchNumber: b.batchNumber,
    startDate: toDateOnly(b.startDate),
    endDate: toDateOnly(b.endDate),
    notes: b.notes,
    createdBy: b.createdBy,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    logCount: b.logs.length,
    /** Prep stock pools with at least one log filed under this batch —
     * what the Preparation Log page filters its cards by. */
    preparedIngredientIds: Array.from(new Set(b.logs.map((l) => l.preparedIngredientId))),
  };
}

const batchInclude = { logs: { select: { preparedIngredientId: true } } } as const;

const AUDIT_FIELDS = ["batchNumber", "startDate", "endDate", "notes"] as const;

function auditView(b: { batchNumber: number; startDate: Date; endDate: Date; notes: string | null }) {
  return {
    batchNumber: b.batchNumber,
    startDate: toDateOnly(b.startDate),
    endDate: toDateOnly(b.endDate),
    notes: b.notes,
  };
}

function batchLabel(b: { year: number; month: number; batchNumber: number }) {
  return `Batch ${b.batchNumber} (${b.year}-${String(b.month).padStart(2, "0")})`;
}

/** GET /api/prep-batches?year=2026&month=3 — one month's batches, in order. */
export async function getPrepBatches(req: Request, res: Response) {
  try {
    const ym = parseYearMonth(req.query.year, req.query.month);
    if (!ym) return res.status(400).json({ message: "year and month (1–12) are required" });

    const batches = await prisma.prepBatch.findMany({
      where: ym,
      include: batchInclude,
      orderBy: { batchNumber: "asc" },
    });
    res.json(batches.map(serializeBatch));
  } catch (error) {
    console.error("getPrepBatches error:", error);
    res.status(500).json({ message: "Failed to fetch prep batches" });
  }
}

/**
 * POST /api/prep-batches
 * Body: { year, month, startDate, endDate, notes? }
 * The batch number is always assigned server-side as (highest this
 * month) + 1, so "+ Batch" can never collide or skip.
 */
export async function createPrepBatch(req: Request, res: Response) {
  try {
    const ym = parseYearMonth(req.body?.year, req.body?.month);
    if (!ym) return res.status(400).json({ message: "year and month (1–12) are required" });
    const startDate = parseDateOnly(req.body?.startDate);
    const endDate = parseDateOnly(req.body?.endDate);
    if (!startDate || !endDate) {
      return res.status(400).json({ message: "Start date and end date are required (YYYY-MM-DD)." });
    }
    if (endDate < startDate) {
      return res.status(400).json({ message: "End date can't be before the start date." });
    }
    const notes = typeof req.body?.notes === "string" && req.body.notes.trim() ? req.body.notes.trim() : null;

    // Retry once on a unique-key race (two people pressing "+ Batch"
    // at the same moment both computing the same next number).
    for (let attempt = 0; attempt < 2; attempt++) {
      const last = await prisma.prepBatch.findFirst({
        where: ym,
        orderBy: { batchNumber: "desc" },
        select: { batchNumber: true },
      });
      try {
        const created = await prisma.prepBatch.create({
          data: {
            ...ym,
            batchNumber: (last?.batchNumber ?? 0) + 1,
            startDate,
            endDate,
            notes,
            createdBy: req.actorName ?? null,
          },
          include: batchInclude,
        });
        await logActivity(prisma, {
          entityType: "PrepBatch",
          entityId: created.id,
          entityName: batchLabel(created),
          action: "CREATE",
          changes: diffFields({}, auditView(created), AUDIT_FIELDS),
          actorName: req.actorName,
        });
        return res.status(201).json(serializeBatch(created));
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && attempt === 0) {
          continue;
        }
        throw err;
      }
    }
  } catch (error) {
    console.error("createPrepBatch error:", error);
    res.status(500).json({ message: "Failed to create prep batch" });
  }
}

/**
 * PUT /api/prep-batches/:id
 * Body: { startDate, endDate, notes? } — only the dates/notes are
 * editable; the year/month/number identify the batch.
 */
export async function updatePrepBatch(req: Request, res: Response) {
  try {
    const existing = await prisma.prepBatch.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Prep batch not found" });

    const startDate = parseDateOnly(req.body?.startDate);
    const endDate = parseDateOnly(req.body?.endDate);
    if (!startDate || !endDate) {
      return res.status(400).json({ message: "Start date and end date are required (YYYY-MM-DD)." });
    }
    if (endDate < startDate) {
      return res.status(400).json({ message: "End date can't be before the start date." });
    }
    const notes = typeof req.body?.notes === "string" && req.body.notes.trim() ? req.body.notes.trim() : null;

    const updated = await prisma.prepBatch.update({
      where: { id: existing.id },
      data: { startDate, endDate, notes },
      include: batchInclude,
    });
    await logActivity(prisma, {
      entityType: "PrepBatch",
      entityId: updated.id,
      entityName: batchLabel(updated),
      action: "UPDATE",
      changes: diffFields(auditView(existing), auditView(updated), AUDIT_FIELDS),
      actorName: req.actorName,
    });
    res.json(serializeBatch(updated));
  } catch (error) {
    console.error("updatePrepBatch error:", error);
    res.status(500).json({ message: "Failed to update prep batch" });
  }
}

/** DELETE /api/prep-batches/:id — refused while any log is filed under it. */
export async function deletePrepBatch(req: Request, res: Response) {
  try {
    const existing = await prisma.prepBatch.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { logs: true } } },
    });
    if (!existing) return res.status(404).json({ message: "Prep batch not found" });
    if (existing._count.logs > 0) {
      return res.status(409).json({
        message: `${batchLabel(existing)} still has ${existing._count.logs} prep log(s) filed under it — delete those logs first.`,
      });
    }

    await prisma.prepBatch.delete({ where: { id: existing.id } });
    await logActivity(prisma, {
      entityType: "PrepBatch",
      entityId: existing.id,
      entityName: batchLabel(existing),
      action: "DELETE",
      changes: diffFields(auditView(existing), {}, AUDIT_FIELDS),
      actorName: req.actorName,
    });
    res.status(204).send();
  } catch (error) {
    console.error("deletePrepBatch error:", error);
    res.status(500).json({ message: "Failed to delete prep batch" });
  }
}
