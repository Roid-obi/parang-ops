import { InventoryItemType, Prisma } from "@prisma/client";
import { Request, Response } from "express";

/** A problem the person can fix; its message goes straight to the screen. */
export class PortalError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

export interface Actor {
  id: string;
  name: string;
}

export function actorOf(req: Request): Actor {
  return { id: req.auth!.accountId, name: req.actorName ?? req.auth!.displayName };
}

export function handle(work: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      res.json(await work(req));
    } catch (error) {
      if (error instanceof PortalError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error(`portal ${req.method} ${req.path} error:`, error);
      res.status(500).json({ message: "Gagal menyimpan. Silakan coba lagi." });
    }
  };
}

export function parseKey(value: unknown): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 80) {
    throw new PortalError("Muat ulang halaman, lalu coba lagi.");
  }
  return value;
}

export function parseQuantity(value: unknown, label: string): number {
  const quantity = value === "" || value === null || value === undefined ? NaN : Number(value);
  if (!Number.isFinite(quantity) || quantity < 0) throw new PortalError(`Isi ${label} dengan angka.`);
  return quantity;
}

const MAX_TEXT = 300;

export function parseText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.trim().slice(0, MAX_TEXT) || null;
}

export function parseReason(value: unknown): string {
  const reason = parseText(value);
  if (!reason || reason.length < 3) throw new PortalError("Alasan wajib diisi.");
  return reason;
}

export function formatQuantity(value: number): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

/** Undoing a record after its items were counted in a stock opname would
 * move the counted result, so that is refused. */
export async function assertNotCountedSince(
  tx: Prisma.TransactionClient,
  since: Date,
  items: { itemType: InventoryItemType; itemId: string }[]
) {
  const opname = await tx.stockOpname.findFirst({
    where: {
      countedAt: { gte: since },
      OR: [{ isComplete: true }, { items: { some: { OR: items } } }],
    },
    select: { id: true },
  });
  if (opname) {
    throw new PortalError(
      "Barang sudah dihitung dalam stok opname setelah catatan ini. Lakukan koreksi pada stok opname berikutnya.",
      409
    );
  }
}
