import { AccountTask, WorkJobType } from "@prisma/client";
import { Request, Router } from "express";
import { hasTask, requireTask } from "../middleware/tasks";
import prisma from "../prismaClient";
import {
  cancelJob,
  checkJob,
  finishJob,
  getJobType,
  listJobs,
  reportIssue,
  startJob,
} from "../services/portalJobs";
import {
  cancelIntake,
  checkIntake,
  createIntake,
  getPurchaseOptions,
  getReceipt,
  listIntakes,
  receiveIntake,
  Viewer,
} from "../services/portalPurchases";
import { manageJobs, managePurchases, parseRange } from "../services/portalManage";
import { getJobOptions } from "../services/portalRecipes";
import { actorOf, handle, parseKey, parseQuantity, parseReason, parseText, PortalError } from "../utils/portal";

const router = Router();

/** Reads amounts keyed by id; an empty field is an error
 * unless `empty` gives it a value. */
function parseAmounts(value: unknown, label: string, empty?: number): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new PortalError(`Isi ${label}.`);
  return Object.fromEntries(
    Object.entries(value).map(([id, amount]) => [id, parseQuantity(amount === "" ? empty : amount, label)])
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

const viewerOf = (req: Request): Viewer => ({
  id: req.auth!.accountId,
  seesPrices: req.auth!.role !== "OPS",
});

const isSupervisor = (req: Request) => hasTask(req.auth, "SUPERVISOR");

function parseJobType(value: unknown): WorkJobType {
  if (value !== "PREP" && value !== "REPACK") throw new PortalError("Jenis pekerjaan tidak valid.");
  return value;
}

/** Prep people touch prep jobs only, repack people repack jobs only. */
function assertJobAccess(req: Request, type: WorkJobType, ...also: AccountTask[]) {
  if (!hasTask(req.auth, type, ...also)) throw new PortalError("Akun Anda tidak memiliki akses untuk tugas ini.", 403);
}

router.get(
  "/summary",
  handle(async () => {
    const [waitingIntakes, openPrep, openRepack, uncheckedJobs, uncheckedIntakes] = await Promise.all([
      prisma.purchaseIntake.count({ where: { status: "WAITING" } }),
      prisma.workJob.count({ where: { status: "IN_PROGRESS", type: "PREP" } }),
      prisma.workJob.count({ where: { status: "IN_PROGRESS", type: "REPACK" } }),
      prisma.workJob.count({ where: { status: "DONE", checkedAt: null } }),
      prisma.purchaseIntake.count({ where: { status: "RECEIVED", checkedAt: null } }),
    ]);
    return { waitingIntakes, openPrep, openRepack, unchecked: uncheckedJobs + uncheckedIntakes };
  })
);

router.get("/purchases/options", requireTask("PURCHASING"), handle(getPurchaseOptions));
router.get(
  "/purchases",
  requireTask("PURCHASING", "RECEIVING", "SUPERVISOR"),
  handle(async (req) => {
    const canReceive = hasTask(req.auth, "RECEIVING", "SUPERVISOR");
    const onlyMine = req.query.scope === "mine" || !canReceive;
    return {
      items: await listIntakes(
        { purchasedById: onlyMine ? req.auth!.accountId : undefined, since: daysAgo(14) },
        viewerOf(req)
      ),
    };
  })
);
router.get(
  "/purchases/:id/receipt",
  requireTask("PURCHASING", "RECEIVING", "SUPERVISOR"),
  handle((req) => getReceipt(req.params.id, viewerOf(req)))
);
router.post(
  "/purchases",
  requireTask("PURCHASING"),
  handle((req) =>
    createIntake({ clientKey: parseKey(req.body.clientKey), body: req.body, actor: actorOf(req) }, viewerOf(req))
  )
);
router.post(
  "/purchases/:id/receive",
  requireTask("RECEIVING", "SUPERVISOR"),
  handle((req) =>
    receiveIntake(
      {
        id: req.params.id,
        lines: req.body.lines,
        actor: actorOf(req),
        canReceiveOwn: req.auth!.role === "OWNER",
      },
      viewerOf(req)
    )
  )
);
router.post(
  "/purchases/:id/cancel",
  requireTask("PURCHASING", "SUPERVISOR"),
  handle((req) =>
    cancelIntake(
      {
        id: req.params.id,
        reason: parseReason(req.body.reason),
        actor: actorOf(req),
        isSupervisor: isSupervisor(req),
      },
      viewerOf(req)
    )
  )
);
router.post(
  "/purchases/:id/check",
  requireTask("SUPERVISOR"),
  handle((req) => checkIntake(req.params.id, actorOf(req), viewerOf(req)))
);

router.get(
  "/jobs/options",
  handle(async (req) => {
    const type = parseJobType(req.query.type);
    assertJobAccess(req, type);
    return getJobOptions(type);
  })
);
router.get(
  "/jobs",
  handle(async (req) => {
    const since = daysAgo(7);
    if (req.query.type === undefined) {
      if (!isSupervisor(req)) throw new PortalError("Akun Anda tidak memiliki akses untuk tugas ini.", 403);
      return { items: await listJobs({ since }) };
    }
    const type = parseJobType(req.query.type);
    assertJobAccess(req, type, "SUPERVISOR");
    return { items: await listJobs({ type, since }) };
  })
);
router.post(
  "/jobs",
  handle(async (req) => {
    const type = parseJobType(req.body.type);
    assertJobAccess(req, type);
    return startJob({
      clientKey: parseKey(req.body.clientKey),
      type,
      recipeId: String(req.body.recipeId ?? ""),
      plannedQty: parseQuantity(req.body.plannedQty, "jumlah yang dibuat"),
      taken: parseAmounts(req.body.taken, "semua bahan yang diambil"),
      actor: actorOf(req),
    });
  })
);
router.post(
  "/jobs/:id/issues",
  handle(async (req) => {
    assertJobAccess(req, await getJobType(req.params.id));
    const { inputId, quantity, wasteReason, note, clientKey } = req.body;
    return reportIssue({
      jobId: req.params.id,
      clientKey: parseKey(clientKey),
      inputId: typeof inputId === "string" && inputId ? inputId : null,
      quantity: inputId ? parseQuantity(quantity, "jumlah yang terbuang") : 0,
      wasteReason,
      note: parseText(note),
      actor: actorOf(req),
    });
  })
);
router.post(
  "/jobs/:id/finish",
  handle(async (req) => {
    assertJobAccess(req, await getJobType(req.params.id));
    return finishJob({
      jobId: req.params.id,
      output: parseQuantity(req.body.output, "hasil yang jadi"),
      returned: parseAmounts(req.body.returned ?? {}, "sisa bahan", 0),
      reason: parseText(req.body.reason),
      actor: actorOf(req),
    });
  })
);
router.post(
  "/jobs/:id/cancel",
  handle(async (req) => {
    assertJobAccess(req, await getJobType(req.params.id), "SUPERVISOR");
    return cancelJob({
      jobId: req.params.id,
      reason: parseReason(req.body.reason),
      actor: actorOf(req),
      isSupervisor: isSupervisor(req),
    });
  })
);
router.post(
  "/jobs/:id/check",
  requireTask("SUPERVISOR"),
  handle((req) => checkJob(req.params.id, actorOf(req)))
);

/** Prices and recipe settings stay with OWNER and ADMIN. */
function assertManager(req: Request) {
  if (req.auth!.role === "OPS") throw new PortalError("Akun Anda tidak memiliki akses ke bagian ini.", 403);
}

router.get(
  "/manage/purchases",
  handle(async (req) => {
    assertManager(req);
    return managePurchases(parseRange(req.query.from, req.query.to), viewerOf(req));
  })
);
router.get(
  "/manage/jobs",
  requireTask("SUPERVISOR"),
  handle((req) => manageJobs(parseJobType(req.query.type), parseRange(req.query.from, req.query.to)))
);

export default router;
