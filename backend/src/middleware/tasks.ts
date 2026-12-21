import { AccountTask } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { AuthContext } from "./auth";

/** OWNER and ADMIN may do every task; OPS only the ones ticked on the
 * Pengguna page. */
export function hasTask(auth: AuthContext | undefined, ...tasks: AccountTask[]): boolean {
  if (!auth) return false;
  return auth.role !== "OPS" || tasks.some((task) => auth.tasks.includes(task));
}

export function requireTask(...tasks: AccountTask[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (hasTask(req.auth, ...tasks)) return next();
    res.status(403).json({ code: "FORBIDDEN", message: "Akun Anda tidak memiliki akses untuk tugas ini." });
  };
}

const TASK_ACCOUNT_PATHS = ["/portal", "/attendance", "/staff", "/cleanup-tasks"];
const SUPERVISOR_PATHS = [
  "/stock-opnames",
  "/inventory-adjustments",
  "/ingredients",
  "/packed-stocks",
  "/prepared-ingredients",
];

/** Finished drinks thrown away are kept with the sales, so the Waste Log
 * needs this slice of them, and the menu list to pick a drink from. */
function isWastedProductRequest(req: Request): boolean {
  if (req.path === "/menus") return req.method === "GET";
  if (req.path !== "/transactions") return false;
  return (
    (req.method === "GET" && req.query.category === "WASTE") ||
    (req.method === "POST" && req.body?.category === "WASTE")
  );
}

/** An OPS account with tasks reaches only the portals and its attendance.
 * A supervisor also gets stock opname and the waste and usage logs.
 * Purchases, sales and recipes stay with OWNER and ADMIN. */
export function limitTaskAccounts(req: Request, res: Response, next: NextFunction) {
  const auth = req.auth;
  if (!auth || auth.role !== "OPS" || auth.tasks.length === 0) return next();
  if (auth.tasks.includes("SUPERVISOR") && isWastedProductRequest(req)) return next();
  const allowed = auth.tasks.includes("SUPERVISOR")
    ? [...TASK_ACCOUNT_PATHS, ...SUPERVISOR_PATHS]
    : TASK_ACCOUNT_PATHS;
  if (allowed.some((path) => req.path === path || req.path.startsWith(`${path}/`))) return next();
  res.status(403).json({ code: "FORBIDDEN", message: "Akun Anda tidak memiliki akses ke bagian ini." });
}
