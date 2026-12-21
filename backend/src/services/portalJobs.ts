import {
  InventoryItemType,
  PrepIngredientSourceType,
  Prisma,
  WasteReason,
  WorkJobStatus,
  WorkJobType,
} from "@prisma/client";
import prisma from "../prismaClient";
import { logActivity } from "../utils/activityLog";
import { Actor, assertNotCountedSince, formatQuantity, PortalError } from "../utils/portal";
import { stockTransaction } from "../utils/stockLock";
import { describeWasteReason, isWasteReason, WASTE_REASON_LABELS } from "../utils/wasteReason";
import { storePrepResult, storeRepackResult, undoPrepResult, undoRepackResult } from "./portalResults";
import { findRecipe } from "./portalRecipes";
import { Allocation, EPSILON, returnMaterial, splitAllocations, takeMaterial, totalOf } from "./portalStock";

type Tx = Prisma.TransactionClient;

/** A prep result further from the recipe than this needs a reason. */
const PREP_TOLERANCE = 0.05;
/** Material missing from a repack beyond this share needs a reason. */
const REPACK_TOLERANCE = 0.02;
const TX_OPTIONS = { timeout: 30_000 };

const ITEM_TYPE: Record<PrepIngredientSourceType, InventoryItemType> = {
  RAW: "RAW",
  REPACKED: "PACKED",
  PREP: "PREPARED",
};

const JOB_LABEL: Record<WorkJobType, string> = { PREP: "Prep", REPACK: "Repack" };

const jobInclude = {
  inputs: { orderBy: { position: "asc" } },
  issues: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.WorkJobInclude;

export type Job = Prisma.WorkJobGetPayload<{ include: typeof jobInclude }>;

/** A material line and the part of it that went into the product. */
export interface SettledInput {
  input: Job["inputs"][number];
  used: Allocation[];
}

const allocationsOf = (input: { allocations: Prisma.JsonValue }) =>
  input.allocations as unknown as Allocation[];

const toJson = (allocations: Allocation[]) => allocations as unknown as Prisma.InputJsonValue;

function serializeJob(job: Job) {
  const { clientKey, prepItemId, repackedItemId, preparationLogId, packedStockId, ...visible } = job;
  return {
    ...visible,
    inputs: job.inputs.map(({ allocations, jobId, position, ...input }) => input),
    issues: job.issues.map(({ id, inputId, quantity, wasteReason, note, recordedBy, createdAt }) => ({
      id,
      inputId,
      quantity,
      label: WASTE_REASON_LABELS[wasteReason],
      note,
      recordedBy,
      createdAt,
    })),
  };
}

export async function listJobs(filter: {
  type?: WorkJobType;
  status?: WorkJobStatus;
  since?: Date;
  /** Started in this range, plus everything still running. */
  range?: { from: Date; to: Date };
}) {
  const { type, status, since, range } = filter;
  const jobs = await prisma.workJob.findMany({
    where: {
      type,
      status,
      ...(since && { OR: [{ status: "IN_PROGRESS" }, { startedAt: { gte: since } }] }),
      ...(range && { OR: [{ status: "IN_PROGRESS" }, { startedAt: { gte: range.from, lte: range.to } }] }),
    },
    include: jobInclude,
    orderBy: { startedAt: "desc" },
    take: range ? 1000 : 100,
  });
  return jobs.map(serializeJob);
}

async function findJob(tx: Tx, id: string): Promise<Job> {
  const job = await tx.workJob.findUnique({ where: { id }, include: jobInclude });
  if (!job) throw new PortalError("Pekerjaan tidak ditemukan.", 404);
  return job;
}

async function reload(tx: Tx, id: string) {
  return serializeJob(await findJob(tx, id));
}

export async function getJobType(id: string): Promise<WorkJobType> {
  return (await findJob(prisma, id)).type;
}

function logJob(
  tx: Tx,
  job: { id: string; type: WorkJobType; name: string },
  action: "CREATE" | "UPDATE",
  actor: Actor,
  changes: { field: string; from: unknown; to: unknown }[]
) {
  return logActivity(tx, {
    entityType: "WorkJob",
    entityId: job.id,
    entityName: `${JOB_LABEL[job.type]} ${job.name}`,
    action,
    changes,
    actorName: actor.name,
  });
}

export function startJob(params: {
  clientKey: string;
  type: WorkJobType;
  recipeId: string;
  plannedQty: number;
  /** Amounts actually taken, by the sourceId of the recipe line. */
  taken: Record<string, number>;
  actor: Actor;
}) {
  const { clientKey, type, recipeId, plannedQty, taken, actor } = params;
  return stockTransaction(async (tx) => {
    const repeated = await tx.workJob.findUnique({ where: { clientKey } });
    if (repeated) return reload(tx, repeated.id);

    const recipe = await findRecipe(tx, type, recipeId);
    if (!recipe) throw new PortalError("Resep ini tidak aktif. Pilih yang lain.", 404);
    if (plannedQty <= 0) throw new PortalError("Jumlah yang dibuat harus lebih dari 0.");
    if (type === "REPACK" && !Number.isInteger(plannedQty)) {
      throw new PortalError("Jumlah bungkus harus angka bulat.");
    }
    const isSameRecipe =
      Object.keys(taken).length === recipe.lines.length && recipe.lines.every((line) => line.sourceId in taken);
    if (!isSameRecipe) {
      throw new PortalError("Resep baru saja diubah. Muat ulang halaman ini.", 409);
    }
    if (Object.values(taken).every((quantity) => quantity === 0)) throw new PortalError("Isi bahan yang diambil.");

    const inputs: Prisma.WorkJobInputCreateWithoutJobInput[] = [];
    for (const [position, line] of recipe.lines.entries()) {
      const { sourceType, sourceId, name, unit, unitHint } = line;
      const takenQty = taken[sourceId];
      if (sourceType === "REPACKED" && !Number.isInteger(takenQty)) {
        throw new PortalError(`${name} hanya dapat diambil per kemasan utuh.`);
      }
      const allocations = takenQty > 0 ? await takeMaterial(tx, { ...line, quantity: takenQty }) : [];
      inputs.push({
        sourceType,
        name,
        unit,
        unitHint,
        standardQty: line.quantity * plannedQty,
        takenQty,
        allocations: toJson(allocations),
        position,
      });
    }

    const job = await tx.workJob.create({
      data: {
        clientKey,
        type,
        prepItemId: type === "PREP" ? recipe.id : null,
        repackedItemId: type === "REPACK" ? recipe.id : null,
        name: recipe.name,
        outputUnit: recipe.outputUnit,
        plannedQty,
        standardOutput: recipe.outputQty * plannedQty,
        operatorId: actor.id,
        operatorName: actor.name,
        inputs: { create: inputs },
      },
    });
    await logJob(tx, job, "CREATE", actor, [{ field: "status", from: null, to: "IN_PROGRESS" }]);
    return reload(tx, job.id);
  }, TX_OPTIONS);
}

function assertInProgress(job: Job) {
  if (job.status === "CANCELLED") throw new PortalError("Pekerjaan ini sudah dibatalkan.", 409);
  if (job.status === "DONE") throw new PortalError("Pekerjaan ini sudah selesai.", 409);
}

const lostQuantity = (job: Job, inputId: string) =>
  job.issues.filter((i) => i.inputId === inputId).reduce((sum, i) => sum + i.quantity, 0);

export function reportIssue(params: {
  jobId: string;
  clientKey: string;
  inputId: string | null;
  quantity: number;
  wasteReason: unknown;
  note: string | null;
  actor: Actor;
}) {
  const { jobId, clientKey, inputId, quantity, wasteReason, note, actor } = params;
  return stockTransaction(async (tx) => {
    const job = await findJob(tx, jobId);
    if (job.issues.some((issue) => issue.clientKey === clientKey)) return serializeJob(job);
    assertInProgress(job);
    if (!isWasteReason(wasteReason)) throw new PortalError("Pilih jenis kendala.");
    if (wasteReason === "OTHER" && !note) throw new PortalError("Isi keterangan kendala.");

    if (inputId) {
      const input = job.inputs.find((i) => i.id === inputId);
      if (!input) throw new PortalError("Bahan tidak termasuk dalam pekerjaan ini.");
      if (quantity <= 0) throw new PortalError("Isi jumlah yang terbuang.");
      const left = input.takenQty - lostQuantity(job, inputId);
      if (quantity > left + EPSILON) {
        throw new PortalError(
          `Sisa ${input.name} dalam pekerjaan ini: ${formatQuantity(left)} ${input.unit}.`
        );
      }
    } else if (!note) {
      throw new PortalError("Isi keterangan kendala.");
    }

    await tx.workJobIssue.create({
      data: {
        clientKey,
        jobId,
        inputId,
        quantity: inputId ? quantity : 0,
        wasteReason,
        note,
        recordedBy: actor.name,
      },
    });
    return reload(tx, jobId);
  });
}

interface LossDetails {
  wasteReason: WasteReason;
  note: string | null;
  recordedBy: string;
  at: Date;
}

/** Books material in the waste log. It left stock when the job started, so
 * stock does not move again here. */
async function recordLoss(
  tx: Tx,
  job: Job,
  sourceType: PrepIngredientSourceType,
  lost: Allocation[],
  { wasteReason, note, recordedBy, at }: LossDetails
) {
  const reason = [`${JOB_LABEL[job.type]} ${job.name}`, note].filter(Boolean).join(": ");
  for (const { itemId, quantity, cost } of lost) {
    const pack =
      sourceType === "REPACKED"
        ? await tx.packedStock.findUniqueOrThrow({ where: { id: itemId } })
        : null;
    await tx.inventoryAdjustment.create({
      data: {
        category: "WASTE",
        itemType: ITEM_TYPE[sourceType],
        rawIngredientId: sourceType === "RAW" ? itemId : null,
        packedStockId: pack?.id ?? null,
        preparedIngredientId: sourceType === "PREP" ? itemId : null,
        quantity: pack ? quantity * pack.weightPerPack : quantity,
        cost,
        wasteReason,
        reason,
        recordedBy,
        createdAt: at,
        workJobId: job.id,
      },
    });
    if (sourceType !== "RAW") continue;
    await tx.rawIngredientStockEvent.create({
      data: {
        rawIngredientId: itemId,
        type: "ADJUSTMENT",
        quantityDelta: -quantity,
        costDelta: -cost,
        note: describeWasteReason(wasteReason, reason),
        recordedBy,
        createdAt: at,
      },
    });
  }
}

/** Puts leftovers back and books the reported losses. */
async function settleInputs(tx: Tx, job: Job, returned: Record<string, number>): Promise<SettledInput[]> {
  const settled: SettledInput[] = [];
  for (const input of job.inputs) {
    const back = returned[input.id] ?? 0;
    const lost = lostQuantity(job, input.id);
    if (back + lost > input.takenQty + EPSILON) {
      const lostNote = lost > 0 ? `, terbuang ${formatQuantity(lost)}` : "";
      throw new PortalError(
        `Sisa ${input.name} melebihi jumlah yang diambil: diambil ${formatQuantity(input.takenQty)} ${input.unit}${lostNote}.`
      );
    }
    if (input.sourceType === "REPACKED" && !Number.isInteger(back)) {
      throw new PortalError(
        `${input.name} hanya dapat dikembalikan per kemasan utuh. Kemasan yang sudah dibuka dicatat sebagai kendala.`
      );
    }

    const leftover = splitAllocations(allocationsOf(input), back);
    await returnMaterial(tx, input.sourceType, leftover.cut);
    let used = leftover.kept;
    for (const issue of job.issues.filter((i) => i.inputId === input.id)) {
      const { cut, kept } = splitAllocations(used, issue.quantity);
      await recordLoss(tx, job, input.sourceType, cut, { ...issue, at: issue.createdAt });
      used = kept;
    }
    settled.push({ input, used });
  }
  return settled;
}

async function saveInputs(tx: Tx, settled: SettledInput[], returned: Record<string, number>) {
  for (const { input, used } of settled) {
    await tx.workJobInput.update({
      where: { id: input.id },
      data: { returnedQty: returned[input.id] ?? 0, allocations: toJson(used) },
    });
  }
}

const describeShare = (share: number) =>
  `${formatQuantity(Math.round(Math.abs(share) * 1000) / 10)}% ${share > 0 ? "di atas" : "di bawah"}`;

/** What a supervisor should look at before anything else. */
function materialFlags(job: Job): string[] {
  const flags = job.issues.length > 0 ? [`${job.issues.length} kendala dilaporkan`] : [];
  if (job.type === "REPACK") return flags;
  for (const input of job.inputs) {
    if (input.sourceType === "REPACKED" || input.standardQty <= 0) continue;
    const share = input.takenQty / input.standardQty - 1;
    if (Math.abs(share) > PREP_TOLERANCE) {
      flags.push(`${input.name} diambil ${describeShare(share)} takaran`);
    }
  }
  return flags;
}

function checkPrepOutput(job: Job, output: number, reason: string | null): string[] {
  const share = output / job.standardOutput - 1;
  if (Math.abs(share) <= PREP_TOLERANCE + EPSILON) return [];
  const message = `Hasil ${describeShare(share)} resep`;
  if (!reason) throw new PortalError(`${message}. Timbang ulang atau isi keterangan.`);
  return [message];
}

/**
 * Material that neither went into packs, came back, nor was reported.
 * Less material than the packs hold cannot happen, so it is never accepted
 * with a note: one of the counts is wrong and has to be corrected.
 */
async function bookMissingMaterial(
  tx: Tx,
  job: Job,
  settled: SettledInput[],
  packs: number,
  loss: { reason: string | null; recordedBy: string; at: Date }
) {
  const impossible: string[] = [];
  const unexplained: string[] = [];
  const flags: string[] = [];
  const checked = settled.map(({ input, used }) => {
    const perPack = input.standardQty / job.plannedQty;
    const expected = perPack * packs;
    const usedQty = totalOf(used).quantity;
    const difference = usedQty - expected;
    if (Math.abs(difference) > expected * REPACK_TOLERANCE + EPSILON) {
      const f = (value: number) => formatQuantity(Math.round(value * 100) / 100);
      const lost = lostQuantity(job, input.id);
      const back = input.takenQty - lost - usedQty;
      const sum = [`diambil ${f(input.takenQty)}`, lost > 0 && `terbuang ${f(lost)}`, `sisa ${f(back)}`]
        .filter(Boolean)
        .join(" − ");
      const working = `${sum} = ${f(usedQty)} ${input.unit}, sedangkan ${f(packs)} kemasan × ${f(perPack)} = ${f(expected)} ${input.unit}`;
      if (difference < 0) {
        impossible.push(
          `${input.name} kurang ${f(-difference)} ${input.unit}: ${working}. Periksa jumlah kemasan, sisa, atau kendala yang dilaporkan.`
        );
      } else {
        const message = `${f(difference)} ${input.unit} ${input.name} tidak tercatat`;
        flags.push(message);
        unexplained.push(`${message} (${working}).`);
      }
    }
    return { input, used, difference };
  });
  if (impossible.length > 0) throw new PortalError(impossible.join(" "));
  if (unexplained.length > 0 && !loss.reason) {
    throw new PortalError(`${unexplained.join(" ")} Timbang ulang atau isi keterangan.`);
  }

  const result: SettledInput[] = [];
  for (const { input, used, difference } of checked) {
    const { cut, kept } = splitAllocations(used, Math.max(0, difference));
    await recordLoss(tx, job, input.sourceType, cut, {
      wasteReason: "OTHER",
      note: loss.reason ?? "selisih timbang",
      recordedBy: loss.recordedBy,
      at: loss.at,
    });
    result.push({ input, used: kept });
  }
  return { settled: result, flags };
}

export function finishJob(params: {
  jobId: string;
  output: number;
  returned: Record<string, number>;
  reason: string | null;
  actor: Actor;
}) {
  const { jobId, output, returned, reason, actor } = params;
  return stockTransaction(async (tx) => {
    const job = await findJob(tx, jobId);
    // A second tap, or a retry after a dropped connection.
    if (job.status === "DONE") return serializeJob(job);
    assertInProgress(job);
    if (job.type === "REPACK" && !Number.isInteger(output)) {
      throw new PortalError("Jumlah bungkus harus angka bulat.");
    }

    const now = new Date();
    const flags = materialFlags(job);
    let settled = await settleInputs(tx, job, returned);
    let preparationLogId: string | null = null;
    let packedStockId: string | null = null;

    if (output === 0) {
      if (!reason) throw new PortalError("Hasil 0. Isi keterangan.");
      flags.unshift("Gagal, tanpa hasil");
      for (const { input, used } of settled) {
        await recordLoss(tx, job, input.sourceType, used, {
          wasteReason: "FAILED_PRODUCTION",
          note: reason,
          recordedBy: actor.name,
          at: now,
        });
      }
      settled = settled.map(({ input }) => ({ input, used: [] }));
    } else if (
      settled.every(({ used }) => totalOf(used).quantity <= EPSILON)
    ) {
      throw new PortalError("Seluruh bahan tercatat dikembalikan atau terbuang, padahal terdapat hasil. Periksa kembali jumlah sisa.");
    } else if (job.type === "PREP") {
      flags.unshift(...checkPrepOutput(job, output, reason));
      preparationLogId = await storePrepResult(tx, job, settled, { quantity: output, by: actor.name, at: now });
    } else {
      const missing = await bookMissingMaterial(tx, job, settled, output, {
        reason,
        recordedBy: actor.name,
        at: now,
      });
      settled = missing.settled;
      flags.unshift(...missing.flags);
      packedStockId = await storeRepackResult(tx, job, settled, { quantity: output, by: actor.name, at: now });
    }

    await saveInputs(tx, settled, returned);
    await tx.workJob.update({
      where: { id: jobId },
      data: {
        status: "DONE",
        actualOutput: output,
        reason,
        flags,
        finishedById: actor.id,
        finishedBy: actor.name,
        finishedAt: now,
        preparationLogId,
        packedStockId,
      },
    });
    await logJob(tx, job, "UPDATE", actor, [
      { field: "status", from: "IN_PROGRESS", to: "DONE" },
      { field: "output", from: job.standardOutput, to: output },
    ]);
    return reload(tx, jobId);
  }, TX_OPTIONS);
}

async function undoFinishedJob(tx: Tx, job: Job) {
  if (job.actualOutput === 0) {
    throw new PortalError("Pekerjaan gagal tidak memiliki hasil untuk dibatalkan.", 409);
  }
  const materials = job.inputs.flatMap((input) =>
    allocationsOf(input).map(({ itemId }) => ({ itemType: ITEM_TYPE[input.sourceType], itemId }))
  );
  const cost = job.inputs.reduce((sum, input) => sum + totalOf(allocationsOf(input)).cost, 0);
  const result = job.type === "PREP" ? await undoPrepResult(tx, job, cost) : await undoRepackResult(tx, job);
  await assertNotCountedSince(tx, job.startedAt, [result, ...materials]);
  for (const input of job.inputs) await returnMaterial(tx, input.sourceType, allocationsOf(input));
}

async function undoOpenJob(tx: Tx, job: Job, reason: string, actor: Actor) {
  const returned = Object.fromEntries(
    job.inputs.map((input) => {
      const left = input.takenQty - lostQuantity(job, input.id);
      return [input.id, input.sourceType === "REPACKED" ? Math.floor(left + EPSILON) : left];
    })
  );
  const settled = await settleInputs(tx, job, returned);
  // Only the rest of an opened pack can be left over here.
  for (const { input, used } of settled) {
    await recordLoss(tx, job, input.sourceType, used, {
      wasteReason: "OTHER",
      note: `kemasan sudah terbuka, pekerjaan dibatalkan (${reason})`,
      recordedBy: actor.name,
      at: new Date(),
    });
  }
  await saveInputs(
    tx,
    settled.map(({ input }) => ({ input, used: [] })),
    returned
  );
}

/** Cancels a job and puts its material back. Reported losses stay lost. */
export function cancelJob(params: { jobId: string; reason: string; actor: Actor; isSupervisor: boolean }) {
  const { jobId, reason, actor, isSupervisor } = params;
  return stockTransaction(async (tx) => {
    const job = await findJob(tx, jobId);
    if (job.status === "CANCELLED") return serializeJob(job);
    if (job.status === "DONE") {
      if (!isSupervisor) {
        throw new PortalError("Pekerjaan yang sudah selesai hanya dapat dibatalkan oleh TL atau admin.", 403);
      }
      await undoFinishedJob(tx, job);
    } else {
      await undoOpenJob(tx, job, reason, actor);
    }

    await tx.workJob.update({
      where: { id: jobId },
      data: {
        status: "CANCELLED",
        cancelledBy: actor.name,
        cancelledAt: new Date(),
        cancelReason: reason,
        preparationLogId: null,
        packedStockId: null,
      },
    });
    await logJob(tx, job, "UPDATE", actor, [
      { field: "status", from: job.status, to: "CANCELLED" },
      { field: "cancelReason", from: null, to: reason },
    ]);
    return reload(tx, jobId);
  }, TX_OPTIONS);
}

export async function checkJob(jobId: string, actor: Actor) {
  const job = await findJob(prisma, jobId);
  if (job.status !== "DONE") throw new PortalError("Hanya pekerjaan yang telah selesai yang dapat diperiksa.", 409);
  if ([job.operatorId, job.finishedById].includes(actor.id)) {
    throw new PortalError("Pekerjaan sendiri harus diperiksa oleh petugas lain.", 403);
  }
  if (job.checkedAt) return serializeJob(job);
  await prisma.workJob.update({
    where: { id: jobId },
    data: { checkedBy: actor.name, checkedAt: new Date() },
  });
  return reload(prisma, jobId);
}
