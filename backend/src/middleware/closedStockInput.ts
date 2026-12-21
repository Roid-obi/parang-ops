import { NextFunction, Request, Response } from "express";
import prisma from "../prismaClient";

/** Purchases, repacks and preps are entered in the work portals. The old
 * create and delete routes stay for the owner only, for correcting records
 * from before the portals. Records made by a portal job are cancelled there. */
export async function closedStockInput(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "POST" && req.method !== "DELETE") return next();
  if (req.auth?.role !== "OWNER") {
    return res.status(403).json({ code: "MOVED_TO_PORTAL", message: "Pencatatan ini sekarang dilakukan melalui portal kerja." });
  }
  if (req.method === "POST") return next();
  const id = req.path.slice(1);
  const job = await prisma.workJob.findFirst({
    where: { OR: [{ preparationLogId: id }, { packedStockId: id }] },
    select: { id: true },
  });
  if (!job) return next();
  res.status(409).json({ message: "Catatan ini berasal dari portal kerja. Pembatalan dilakukan melalui Pemeriksaan Harian." });
}
