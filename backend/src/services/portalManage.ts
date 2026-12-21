import { WorkJobType } from "@prisma/client";
import prisma from "../prismaClient";
import { PortalError } from "../utils/portal";
import { listJobs } from "./portalJobs";
import { listIntakes, Viewer } from "./portalPurchases";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 400;

/** "2026-12-01".."2026-12-21" as whole Jakarta days. */
export function parseRange(from: unknown, to: unknown): { from: Date; to: Date } {
  if (typeof from !== "string" || typeof to !== "string" || !DAY.test(from) || !DAY.test(to)) {
    throw new PortalError("Periode tidak valid.");
  }
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + 24 * 60 * 60 * 1000 - 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new PortalError("Periode tidak valid.");
  }
  if (end.getTime() - start.getTime() > MAX_DAYS * 24 * 60 * 60 * 1000) {
    throw new PortalError(`Periode paling panjang ${MAX_DAYS} hari.`);
  }
  return { from: start, to: end };
}

type NumberRow = { id: string; day: string; seq: bigint };

const formatNumber = (prefix: string, row: NumberRow) => `${prefix}-${row.day}-${String(row.seq).padStart(3, "0")}`;

/** PB-20261221-001: the n-th purchase recorded that Jakarta day. Records are
 * never deleted, only cancelled, so a number never changes. */
async function intakeNumbers(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.$queryRaw<NumberRow[]>`
    SELECT id, day, seq FROM (
      SELECT id,
        to_char((created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') AS day,
        ROW_NUMBER() OVER (
          PARTITION BY ((created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date
          ORDER BY created_at, id
        ) AS seq
      FROM purchase_intakes
    ) numbered
    WHERE id = ANY(${ids})`;
  return new Map(rows.map((row) => [row.id, formatNumber("PB", row)]));
}

const JOB_PREFIX: Record<WorkJobType, string> = { PREP: "PRP", REPACK: "RPK" };

async function jobNumbers(type: WorkJobType, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.$queryRaw<NumberRow[]>`
    SELECT id, day, seq FROM (
      SELECT id,
        to_char((started_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') AS day,
        ROW_NUMBER() OVER (
          PARTITION BY ((started_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date
          ORDER BY started_at, id
        ) AS seq
      FROM work_jobs
      WHERE type = ${type}::"WorkJobType"
    ) numbered
    WHERE id = ANY(${ids})`;
  return new Map(rows.map((row) => [row.id, formatNumber(JOB_PREFIX[type], row)]));
}

export async function managePurchases(range: { from: Date; to: Date }, viewer: Viewer) {
  const items = await listIntakes({ range }, viewer);
  const numbers = await intakeNumbers(items.map((item) => item.id));
  return { items: items.map((item) => ({ ...item, number: numbers.get(item.id) ?? "" })) };
}

export async function manageJobs(type: WorkJobType, range: { from: Date; to: Date }) {
  const items = await listJobs({ type, range });
  const numbers = await jobNumbers(type, items.map((item) => item.id));
  return { items: items.map((item) => ({ ...item, number: numbers.get(item.id) ?? "" })) };
}
