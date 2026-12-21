import { Prisma, PurchaseIntakeStatus } from "@prisma/client";
import prisma from "../prismaClient";
import { logActivity } from "../utils/activityLog";
import { daysBetween, jakartaDay } from "../utils/jakartaDate";
import { Actor, assertNotCountedSince, formatQuantity, parseText, PortalError } from "../utils/portal";
import { parseInvoiceNo, parsePaymentMethod, parseReceipt } from "../utils/purchaseInput";
import { baseUnitsPerPurchaseUnit } from "../utils/purchaseUnit";
import { applyPurchase } from "../utils/rawIngredientStock";
import { stockTransaction } from "../utils/stockLock";
import { comparableLowStockThreshold, deriveStockStatus } from "../utils/stockStatus";

type Tx = Prisma.TransactionClient;

/** A receipt may be entered late, but not older than this many days. */
const MAX_DAYS_LATE = 3;
const TX_OPTIONS = { timeout: 60_000 };
const EPSILON = 1e-6;

const intakeInclude = { items: { orderBy: { position: "asc" } } } satisfies Prisma.PurchaseIntakeInclude;
type Intake = Prisma.PurchaseIntakeGetPayload<{ include: typeof intakeInclude }>;

/** Who is looking: prices are for the buyer and the managers only. */
export interface Viewer {
  id: string;
  seesPrices: boolean;
}

function serializeIntake(intake: Intake, viewer: Viewer) {
  const { clientKey, receiptPhoto, items, ...visible } = intake;
  const showPrices = viewer.seesPrices || intake.purchasedById === viewer.id;
  return {
    ...visible,
    hasReceipt: receiptPhoto !== null,
    totalPrice: showPrices ? items.reduce((sum, item) => sum + item.lineTotal, 0) : null,
    items: items.map(({ intakeId, position, lineTotal, ...item }) => ({
      ...item,
      lineTotal: showPrices ? lineTotal : null,
    })),
  };
}

export async function getPurchaseOptions() {
  const [suppliers, raws] = await Promise.all([
    prisma.supplier.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, supplierName: true, items: { select: { rawIngredientId: true } } },
      orderBy: { supplierName: "asc" },
    }),
    prisma.rawIngredient.findMany({ orderBy: { namaBahan: "asc" } }),
  ]);
  return {
    suppliers: suppliers.map(({ id, supplierName, items }) => ({
      id,
      name: supplierName,
      ingredientIds: items.map((item) => item.rawIngredientId),
    })),
    ingredients: raws.map((raw) => ({
      id: raw.id,
      name: raw.namaBahan,
      unit: raw.satuan,
      buyUnit: raw.planningUnit ?? raw.satuan,
      buyUnitSize: raw.planningUnit ? baseUnitsPerPurchaseUnit(raw) : 1,
      stock: raw.stok,
      isLow: raw.stok <= (comparableLowStockThreshold(raw.lowStockThreshold, raw) ?? 0),
    })),
  };
}

export async function listIntakes(
  filter: {
    status?: PurchaseIntakeStatus;
    purchasedById?: string;
    since?: Date;
    /** Purchase dates in this range, plus everything still waiting. */
    range?: { from: Date; to: Date };
  },
  viewer: Viewer
) {
  const { status, purchasedById, since, range } = filter;
  const intakes = await prisma.purchaseIntake.findMany({
    where: {
      status,
      purchasedById,
      ...(since && { OR: [{ status: "WAITING" }, { createdAt: { gte: since } }] }),
      ...(range && { OR: [{ status: "WAITING" }, { purchasedAt: { gte: range.from, lte: range.to } }] }),
    },
    include: intakeInclude,
    orderBy: { createdAt: "desc" },
    take: range ? 1000 : 100,
  });
  return intakes.map((intake) => serializeIntake(intake, viewer));
}

async function findIntake(tx: Tx, id: string): Promise<Intake> {
  const intake = await tx.purchaseIntake.findUnique({ where: { id }, include: intakeInclude });
  if (!intake) throw new PortalError("Belanja tidak ditemukan.", 404);
  return intake;
}

export async function getReceipt(id: string, viewer: Viewer) {
  const intake = await findIntake(prisma, id);
  if (!viewer.seesPrices && intake.purchasedById !== viewer.id) {
    throw new PortalError("Foto nota memuat harga, sehingga hanya dapat dibuka oleh admin.", 403);
  }
  return { receiptPhoto: intake.receiptPhoto };
}

function parseBuyDate(value: unknown): Date {
  const today = jakartaDay(new Date());
  const day = typeof value === "string" && value ? value : today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) {
    throw new PortalError("Tanggal pembelian tidak valid.");
  }
  const daysLate = daysBetween(day, today);
  if (daysLate < 0) throw new PortalError("Tanggal pembelian tidak boleh melewati hari ini.");
  if (daysLate > MAX_DAYS_LATE) {
    throw new PortalError(`Pembelian paling lambat dicatat ${MAX_DAYS_LATE} hari setelah tanggal belanja. Hubungi admin.`);
  }
  return new Date(day);
}

function logIntake(
  tx: Tx,
  intake: { id: string; supplier: string },
  action: "CREATE" | "UPDATE",
  actor: Actor,
  changes: { field: string; from: unknown; to: unknown }[]
) {
  return logActivity(tx, {
    entityType: "PurchaseIntake",
    entityId: intake.id,
    entityName: `Belanja ${intake.supplier}`,
    action,
    changes,
    actorName: actor.name,
  });
}

async function buildItems(tx: Tx, value: unknown) {
  if (!Array.isArray(value) || value.length === 0) throw new PortalError("Isi minimal satu barang.");
  const raws = await tx.rawIngredient.findMany({
    where: { id: { in: value.map((item) => String(item?.rawIngredientId)) } },
  });
  const byId = new Map(raws.map((raw) => [raw.id, raw]));
  return value.map((item, position) => {
    const raw = byId.get(String(item?.rawIngredientId));
    if (!raw) throw new PortalError("Pilih barang dari daftar.");
    const quantity = Number(item.quantity);
    const lineTotal = Number(item.lineTotal);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new PortalError(`Isi jumlah ${raw.namaBahan}.`);
    if (!Number.isInteger(lineTotal) || lineTotal < 0 || item.lineTotal === "") {
      throw new PortalError(`Isi total harga ${raw.namaBahan}.`);
    }
    return {
      rawIngredientId: raw.id,
      name: raw.namaBahan,
      unit: raw.satuan,
      buyUnit: raw.planningUnit ?? raw.satuan,
      buyUnitSize: raw.planningUnit ? baseUnitsPerPurchaseUnit(raw) : 1,
      quantity,
      lineTotal,
      position,
    };
  });
}

export async function createIntake(
  params: { clientKey: string; body: Record<string, unknown>; actor: Actor },
  viewer: Viewer
) {
  const { clientKey, body, actor } = params;
  const paymentMethod = parsePaymentMethod(body.paymentMethod);
  const invoiceNo = parseInvoiceNo(body.invoiceNo);
  const receiptPhoto = parseReceipt(body.receiptPhoto);
  if (!receiptPhoto) throw new PortalError("Foto nota wajib dilampirkan.");
  const purchasedAt = parseBuyDate(body.purchasedAt);

  return stockTransaction(async (tx) => {
    const repeated = await tx.purchaseIntake.findUnique({ where: { clientKey }, include: intakeInclude });
    if (repeated) return serializeIntake(repeated, viewer);

    const supplier = await tx.supplier.findUnique({ where: { id: String(body.supplierId ?? "") } });
    if (!supplier) throw new PortalError("Pilih supplier dari daftar.");
    const intake = await tx.purchaseIntake.create({
      data: {
        clientKey,
        supplierId: supplier.id,
        supplier: supplier.supplierName,
        paymentMethod,
        invoiceNo,
        receiptPhoto,
        purchasedAt,
        purchasedById: actor.id,
        purchasedBy: actor.name,
        items: { create: await buildItems(tx, body.items) },
      },
      include: intakeInclude,
    });
    await logIntake(tx, intake, "CREATE", actor, [{ field: "status", from: null, to: "WAITING" }]);
    return serializeIntake(intake, viewer);
  }, TX_OPTIONS);
}

/** Only what was paid for has a price: extra goods add stock, not cost. */
function receivedLine(item: Intake["items"][number], receivedQty: number) {
  const paidShare = Math.min(1, receivedQty / item.quantity);
  return {
    rawIngredientId: item.rawIngredientId,
    quantity: receivedQty * item.buyUnitSize,
    pricePerUnit: Math.round(item.lineTotal / (item.quantity * item.buyUnitSize)),
    lineTotal: Math.round(item.lineTotal * paidShare),
  };
}

export async function receiveIntake(
  params: { id: string; lines: unknown; actor: Actor; canReceiveOwn: boolean },
  viewer: Viewer
) {
  const { id, lines, actor, canReceiveOwn } = params;
  if (!Array.isArray(lines)) throw new PortalError("Isi jumlah yang diterima.");
  return stockTransaction(async (tx) => {
    const intake = await findIntake(tx, id);
    if (intake.status === "RECEIVED") return serializeIntake(intake, viewer);
    if (intake.status === "CANCELLED") throw new PortalError("Pembelian ini sudah dibatalkan.", 409);
    if (intake.purchasedById === actor.id && !canReceiveOwn) {
      throw new PortalError("Pembelian yang Anda catat sendiri harus diterima oleh petugas lain.", 403);
    }

    const received = intake.items.map((item) => {
      const line = lines.find((l) => l?.itemId === item.id);
      const receivedQty = line?.receivedQty === "" || line?.receivedQty == null ? NaN : Number(line.receivedQty);
      if (!Number.isFinite(receivedQty) || receivedQty < 0) {
        throw new PortalError(`Isi jumlah ${item.name} yang diterima. Isi 0 jika tidak datang.`);
      }
      const note = parseText(line.note);
      if (Math.abs(receivedQty - item.quantity) > EPSILON && !note) {
        throw new PortalError(
          `${item.name}: di nota ${formatQuantity(item.quantity)} ${item.buyUnit}, ` +
            `diterima ${formatQuantity(receivedQty)}. Isi alasan selisih.`
        );
      }
      return { item, receivedQty, note };
    });
    if (received.every(({ receivedQty }) => receivedQty === 0)) {
      throw new PortalError("Tidak ada barang yang diterima. Batalkan pembelian ini.");
    }

    const now = new Date();
    const stocked = received
      .filter(({ receivedQty }) => receivedQty > 0)
      .map(({ item, receivedQty }) => receivedLine(item, receivedQty));
    const isPaid = intake.paymentMethod !== "CREDIT";
    const purchase = await tx.purchase.create({
      data: {
        supplier: intake.supplier,
        supplierId: intake.supplierId,
        purchasedBy: intake.purchasedBy,
        purchasedAt: intake.purchasedAt,
        totalPrice: stocked.reduce((sum, line) => sum + line.lineTotal, 0),
        invoiceNo: intake.invoiceNo,
        paymentMethod: intake.paymentMethod,
        isPaid,
        paidAt: isPaid ? intake.purchasedAt : null,
        ...(intake.receiptPhoto && { receipt: { create: { image: intake.receiptPhoto } } }),
        items: { create: stocked },
      },
    });
    await applyPurchase(
      tx,
      stocked.map((line) => ({ ...line, totalPrice: line.lineTotal })),
      { purchasedBy: intake.purchasedBy, purchasedAt: now, supplier: intake.supplier }
    );
    for (const { item, receivedQty, note } of received) {
      await tx.purchaseIntakeItem.update({ where: { id: item.id }, data: { receivedQty, note } });
    }
    await tx.purchaseIntake.update({
      where: { id },
      data: {
        status: "RECEIVED",
        receivedById: actor.id,
        receivedBy: actor.name,
        receivedAt: now,
        purchaseId: purchase.id,
      },
    });
    await logIntake(tx, intake, "UPDATE", actor, [
      { field: "status", from: "WAITING", to: "RECEIVED" },
      ...received
        .filter(({ item, receivedQty }) => Math.abs(receivedQty - item.quantity) > EPSILON)
        .map(({ item, receivedQty }) => ({ field: item.name, from: item.quantity, to: receivedQty })),
    ]);
    return serializeIntake(await findIntake(tx, id), viewer);
  }, TX_OPTIONS);
}

/** Takes received goods back out at the price they came in. */
async function undoReceived(tx: Tx, intake: Intake, actor: Actor) {
  const purchase = await tx.purchase.findUnique({
    where: { id: intake.purchaseId ?? "" },
    include: { items: { include: { rawIngredient: true } } },
  });
  if (!purchase) throw new PortalError("Catatan pembelian aslinya sudah tidak ada.", 409);
  await assertNotCountedSince(
    tx,
    intake.receivedAt!,
    purchase.items.map((line) => ({ itemType: "RAW", itemId: line.rawIngredientId }))
  );
  for (const line of purchase.items) {
    const raw = await tx.rawIngredient.findUniqueOrThrow({ where: { id: line.rawIngredientId } });
    if (raw.stok + EPSILON < line.quantity) {
      throw new PortalError(`${raw.namaBahan} dari pembelian ini sudah digunakan. Lakukan koreksi melalui stok opname.`, 409);
    }
    const stok = raw.stok - line.quantity;
    await tx.rawIngredient.update({
      where: { id: raw.id },
      data: {
        stok,
        hargaBeli: Math.max(0, (raw.hargaBeli ?? 0) - line.lineTotal),
        status: deriveStockStatus(
          stok,
          raw.tanggalExpired,
          comparableLowStockThreshold(raw.lowStockThreshold, raw)
        ),
      },
    });
    await tx.rawIngredientStockEvent.create({
      data: {
        rawIngredientId: raw.id,
        type: "ADJUSTMENT",
        quantityDelta: -line.quantity,
        costDelta: -line.lineTotal,
        note: `Penerimaan dari ${intake.supplier} dibatalkan`,
        recordedBy: actor.name,
      },
    });
  }
  await tx.purchase.delete({ where: { id: purchase.id } });
}

export async function cancelIntake(
  params: { id: string; reason: string; actor: Actor; isSupervisor: boolean },
  viewer: Viewer
) {
  const { id, reason, actor, isSupervisor } = params;
  return stockTransaction(async (tx) => {
    const intake = await findIntake(tx, id);
    if (intake.status === "CANCELLED") return serializeIntake(intake, viewer);
    if (intake.status === "RECEIVED") {
      if (!isSupervisor) throw new PortalError("Barang yang sudah diterima hanya dapat dibatalkan oleh TL atau admin.", 403);
      await undoReceived(tx, intake, actor);
    } else if (intake.purchasedById !== actor.id && !isSupervisor) {
      throw new PortalError("Hanya pencatat pembelian, TL, atau admin yang dapat membatalkan.", 403);
    }
    await tx.purchaseIntake.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledBy: actor.name,
        cancelledAt: new Date(),
        cancelReason: reason,
        purchaseId: null,
      },
    });
    await logIntake(tx, intake, "UPDATE", actor, [
      { field: "status", from: intake.status, to: "CANCELLED" },
      { field: "cancelReason", from: null, to: reason },
    ]);
    return serializeIntake(await findIntake(tx, id), viewer);
  }, TX_OPTIONS);
}

export async function checkIntake(id: string, actor: Actor, viewer: Viewer) {
  const intake = await findIntake(prisma, id);
  if (intake.status !== "RECEIVED") throw new PortalError("Barang belum diterima.", 409);
  if ([intake.purchasedById, intake.receivedById].includes(actor.id)) {
    throw new PortalError("Catatan sendiri harus diperiksa oleh petugas lain.", 403);
  }
  if (intake.checkedAt) return serializeIntake(intake, viewer);
  await prisma.purchaseIntake.update({
    where: { id },
    data: { checkedBy: actor.name, checkedAt: new Date() },
  });
  return serializeIntake(await findIntake(prisma, id), viewer);
}
