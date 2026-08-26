import { Request, Response } from "express";
import { CleanUpSession } from "@prisma/client";
import prisma from "../prismaClient";

/** Normalizes any date-ish input to midnight UTC, so "which day is
 * this for" comparisons never get tripped up by a stray time-of-day
 * component. */
function normalizeDate(input: string | Date): Date {
  const d = new Date(input);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function serializeTask(task: any, date: Date) {
  const completion = task.completions?.[0] ?? null;
  return {
    id: task.id,
    name: task.name,
    session: task.session,
    area: task.area,
    requiresNotes: task.requiresNotes,
    notesLabel: task.notesLabel,
    assignedStaff: task.assignedStaff,
    recurrence: task.recurrence,
    specificDate: task.specificDate,
    rangeStart: task.rangeStart,
    rangeEnd: task.rangeEnd,
    sortOrder: task.sortOrder,
    date: date.toISOString().slice(0, 10),
    completed: Boolean(completion),
    completedAt: completion?.completedAt ?? null,
    completedBy: completion?.completedBy ?? null,
    notes: completion?.notes ?? null,
  };
}

/**
 * GET /api/cleanup-tasks?date=YYYY-MM-DD
 * Returns every task DUE on that date — every ROUTINE task, plus any
 * ONE_TIME task whose specificDate matches, plus any DATE_RANGE task
 * whose range covers it — each merged with its completion record for
 * that specific date (if one exists). Ordered by session, then
 * sortOrder, matching the log book's own Opening → Switch Shift →
 * Closing block order and each card's manual drag-and-drop position.
 */
export async function getCleanUpTasks(req: Request, res: Response) {
  try {
    const date = normalizeDate((req.query.date as string) || new Date());

    const tasks = await prisma.cleanUpTask.findMany({
      where: {
        OR: [
          { recurrence: "ROUTINE" },
          { recurrence: "ONE_TIME", specificDate: date },
          { recurrence: "DATE_RANGE", rangeStart: { lte: date }, rangeEnd: { gte: date } },
        ],
      },
      include: {
        completions: { where: { date } },
      },
      orderBy: [{ sortOrder: "asc" }],
    });

    res.json({ date: date.toISOString().slice(0, 10), items: tasks.map((t) => serializeTask(t, date)) });
  } catch (error) {
    console.error("getCleanUpTasks error:", error);
    res.status(500).json({ message: "Failed to fetch clean-up tasks" });
  }
}

/**
 * POST /api/cleanup-tasks
 * Body: { name, session, area, requiresNotes?, notesLabel?,
 *         assignedStaff?, recurrence, specificDate?, rangeStart?,
 *         rangeEnd? }
 * New tasks are appended to the end of their session (max sortOrder
 * + 1) so they show up last until manually dragged elsewhere.
 */
export async function createCleanUpTask(req: Request, res: Response) {
  try {
    const {
      name,
      session,
      area,
      requiresNotes,
      notesLabel,
      assignedStaff,
      recurrence,
      specificDate,
      rangeStart,
      rangeEnd,
    } = req.body;

    if (!name || !session || !area) {
      return res.status(400).json({ message: "name, session, and area are required" });
    }
    if (recurrence === "ONE_TIME" && !specificDate) {
      return res.status(400).json({ message: "specificDate is required for a one-time task" });
    }
    if (recurrence === "DATE_RANGE" && (!rangeStart || !rangeEnd)) {
      return res.status(400).json({
        message: "rangeStart and rangeEnd are required for a date-range task",
      });
    }

    const maxOrder = await prisma.cleanUpTask.aggregate({
      where: { session },
      _max: { sortOrder: true },
    });

    const task = await prisma.cleanUpTask.create({
      data: {
        name,
        session,
        area,
        requiresNotes: Boolean(requiresNotes),
        notesLabel: requiresNotes ? notesLabel || null : null,
        assignedStaff: assignedStaff || null,
        recurrence: recurrence || "ROUTINE",
        specificDate: recurrence === "ONE_TIME" ? normalizeDate(specificDate) : null,
        rangeStart: recurrence === "DATE_RANGE" ? normalizeDate(rangeStart) : null,
        rangeEnd: recurrence === "DATE_RANGE" ? normalizeDate(rangeEnd) : null,
        sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
      },
    });

    res.status(201).json(serializeTask({ ...task, completions: [] }, normalizeDate(new Date())));
  } catch (error) {
    console.error("createCleanUpTask error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create task",
    });
  }
}

/**
 * PUT /api/cleanup-tasks/:id
 * Edits a task's definition — same fields as create. Does NOT touch
 * sortOrder/session (see reorderCleanUpTasks for drag-and-drop).
 */
export async function updateCleanUpTask(req: Request, res: Response) {
  try {
    const existing = await prisma.cleanUpTask.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Task not found" });

    const {
      name,
      session,
      area,
      requiresNotes,
      notesLabel,
      assignedStaff,
      recurrence,
      specificDate,
      rangeStart,
      rangeEnd,
    } = req.body;

    const newRecurrence = recurrence ?? existing.recurrence;
    const newRequiresNotes = requiresNotes !== undefined ? Boolean(requiresNotes) : existing.requiresNotes;

    const task = await prisma.cleanUpTask.update({
      where: { id: existing.id },
      data: {
        name: name ?? existing.name,
        session: session ?? existing.session,
        area: area ?? existing.area,
        requiresNotes: newRequiresNotes,
        notesLabel: newRequiresNotes ? (notesLabel ?? existing.notesLabel) : null,
        assignedStaff: assignedStaff !== undefined ? assignedStaff || null : existing.assignedStaff,
        recurrence: newRecurrence,
        specificDate:
          newRecurrence === "ONE_TIME"
            ? normalizeDate(specificDate ?? existing.specificDate ?? new Date())
            : null,
        rangeStart:
          newRecurrence === "DATE_RANGE"
            ? normalizeDate(rangeStart ?? existing.rangeStart ?? new Date())
            : null,
        rangeEnd:
          newRecurrence === "DATE_RANGE"
            ? normalizeDate(rangeEnd ?? existing.rangeEnd ?? new Date())
            : null,
      },
    });

    res.json(serializeTask({ ...task, completions: [] }, normalizeDate(new Date())));
  } catch (error) {
    console.error("updateCleanUpTask error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to update task",
    });
  }
}

/**
 * PUT /api/cleanup-tasks/reorder
 * Body: { updates: [{ id, session, sortOrder }] }
 * Bulk position update for drag-and-drop — both within a session
 * (reordering) and across sessions (moving a card to a different
 * column on the same day's board).
 */
export async function reorderCleanUpTasks(req: Request, res: Response) {
  try {
    const { updates } = req.body as {
      updates: { id: string; session: CleanUpSession; sortOrder: number }[];
    };
    if (!Array.isArray(updates)) {
      return res.status(400).json({ message: "updates must be an array" });
    }

    await prisma.$transaction(
      updates.map((u) =>
        prisma.cleanUpTask.update({
          where: { id: u.id },
          data: { session: u.session, sortOrder: u.sortOrder },
        })
      )
    );

    res.status(204).send();
  } catch (error) {
    console.error("reorderCleanUpTasks error:", error);
    res.status(500).json({ message: "Failed to reorder tasks" });
  }
}

/**
 * DELETE /api/cleanup-tasks/:id
 * Cascades its own completion history — deleting a ROUTINE task
 * definition also forgets every day it was ever checked off.
 */
export async function deleteCleanUpTask(req: Request, res: Response) {
  try {
    await prisma.cleanUpTask.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (error) {
    console.error("deleteCleanUpTask error:", error);
    res.status(500).json({ message: "Failed to delete task" });
  }
}

/**
 * POST /api/cleanup-tasks/:id/complete
 * Body: { date, completedBy?, notes? }
 * Checking a box — upserts this task's completion row for that exact
 * date (so re-checking an already-complete task just updates
 * completedBy/notes rather than erroring).
 */
export async function completeCleanUpTask(req: Request, res: Response) {
  try {
    const { date, completedBy, notes } = req.body;
    if (!date) return res.status(400).json({ message: "date is required" });

    const normalizedDate = normalizeDate(date);
    const completion = await prisma.cleanUpTaskCompletion.upsert({
      where: { taskId_date: { taskId: req.params.id, date: normalizedDate } },
      create: {
        taskId: req.params.id,
        date: normalizedDate,
        completedAt: new Date(),
        completedBy: completedBy || null,
        notes: notes || null,
      },
      update: {
        completedAt: new Date(),
        completedBy: completedBy || null,
        notes: notes || null,
      },
    });

    res.status(201).json(completion);
  } catch (error) {
    console.error("completeCleanUpTask error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to complete task",
    });
  }
}

/**
 * DELETE /api/cleanup-tasks/:id/complete?date=YYYY-MM-DD
 * Unchecking a box — removes the completion row entirely (rather than
 * flagging it false) so "no row" and "not done" always mean the same
 * thing.
 */
export async function uncompleteCleanUpTask(req: Request, res: Response) {
  try {
    const date = req.query.date as string;
    if (!date) return res.status(400).json({ message: "date is required" });

    await prisma.cleanUpTaskCompletion
      .delete({
        where: { taskId_date: { taskId: req.params.id, date: normalizeDate(date) } },
      })
      .catch(() => {
        // Already not completed — nothing to do, not an error.
      });

    res.status(204).send();
  } catch (error) {
    console.error("uncompleteCleanUpTask error:", error);
    res.status(500).json({ message: "Failed to uncomplete task" });
  }
}

/**
 * GET /api/cleanup-tasks/history?days=14
 * A per-day completion summary for the last N days (today inclusive)
 * — powers the "History" button's audit view. For each day, recomputes
 * which tasks were actually due that day (same rule as
 * getCleanUpTasks) so a day's total reflects tasks that existed then,
 * not how many exist now.
 */
export async function getCleanUpHistory(req: Request, res: Response) {
  try {
    const days = Math.min(parseInt((req.query.days as string) ?? "14", 10), 90);
    const today = normalizeDate(new Date());

    const allTasks = await prisma.cleanUpTask.findMany();
    const dates = Array.from({ length: days }, (_, i) => {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - i);
      return d;
    });

    const completions = await prisma.cleanUpTaskCompletion.findMany({
      where: { date: { gte: dates[dates.length - 1], lte: today } },
    });
    const completionsByDateKey = new Map<string, number>();
    for (const c of completions) {
      const key = c.date.toISOString().slice(0, 10);
      completionsByDateKey.set(key, (completionsByDateKey.get(key) ?? 0) + 1);
    }

    const summary = dates.map((date) => {
      const dueCount = allTasks.filter((t) => {
        if (t.recurrence === "ROUTINE") return true;
        if (t.recurrence === "ONE_TIME") {
          return t.specificDate && normalizeDate(t.specificDate).getTime() === date.getTime();
        }
        if (t.recurrence === "DATE_RANGE") {
          return (
            t.rangeStart &&
            t.rangeEnd &&
            normalizeDate(t.rangeStart).getTime() <= date.getTime() &&
            normalizeDate(t.rangeEnd).getTime() >= date.getTime()
          );
        }
        return false;
      }).length;
      const key = date.toISOString().slice(0, 10);
      const completedCount = completionsByDateKey.get(key) ?? 0;
      return { date: key, totalTasks: dueCount, completedTasks: Math.min(completedCount, dueCount) };
    });

    res.json({ items: summary });
  } catch (error) {
    console.error("getCleanUpHistory error:", error);
    res.status(500).json({ message: "Failed to fetch history" });
  }
}
