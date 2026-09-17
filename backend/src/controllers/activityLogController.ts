import { Request, Response } from "express";
import { ActivityAction, Prisma } from "@prisma/client";
import prisma from "../prismaClient";

/**
 * GET /api/activity-log
 * ?entityType= / ?action= filter exactly; ?search= matches entityName
 * or actorName (case-insensitive); ?from=&to= filter createdAt;
 * ?entityId= narrows to one record's own history (used by a detail
 * modal's "Riwayat Perubahan" section, not just the standalone page).
 */
export async function getActivityLog(req: Request, res: Response) {
  try {
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);
    const { entityType, entityId, action, search, from, to } = req.query as Record<
      string,
      string | undefined
    >;

    const and: Prisma.ActivityLogWhereInput[] = [];
    if (entityType) and.push({ entityType });
    if (entityId) and.push({ entityId });
    if (action && Object.values(ActivityAction).includes(action as ActivityAction)) {
      and.push({ action: action as ActivityAction });
    }
    if (search) {
      and.push({
        OR: [
          { entityName: { contains: search, mode: "insensitive" } },
          { actorName: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (from || to) {
      and.push({
        createdAt: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        },
      });
    }
    const where = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.activityLog.count({ where }),
    ]);

    res.json({
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getActivityLog error:", error);
    res.status(500).json({ message: "Failed to fetch activity log" });
  }
}

/** Distinct entityType values already logged — powers the page's
 * "Modul" filter dropdown without hardcoding the list twice. */
export async function getActivityLogEntityTypes(_req: Request, res: Response) {
  try {
    const rows = await prisma.activityLog.findMany({
      distinct: ["entityType"],
      select: { entityType: true },
      orderBy: { entityType: "asc" },
    });
    res.json({ entityTypes: rows.map((r) => r.entityType) });
  } catch (error) {
    console.error("getActivityLogEntityTypes error:", error);
    res.status(500).json({ message: "Failed to fetch entity types" });
  }
}
