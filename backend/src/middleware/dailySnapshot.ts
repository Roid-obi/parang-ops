import { NextFunction, Request, Response } from "express";
import { recordDailySnapshot } from "../services/inventoryHistory";

/** Saves the day's opening inventory value before anything can change it
 * (see services/inventoryHistory.ts). A failure must not stop the work. */
export async function snapshotBeforeChanges(req: Request, _res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      await recordDailySnapshot();
    } catch (error) {
      console.error("recordDailySnapshot error:", error);
    }
  }
  next();
}
