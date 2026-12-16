import { Request, Response } from "express";
import { Prisma, PurchasePaymentMethod } from "@prisma/client";
import prisma from "../prismaClient";
import { applyPurchase } from "../utils/rawIngredientStock";
import { diffFields, logActivity } from "../utils/activityLog";
import { jakartaDay } from "../utils/jakartaDate";

const PAYMENT_METHODS = Object.values(PurchasePaymentMethod) as string[];
const MAX_INVOICE_LENGTH = 100;
/** The form shrinks photos to a few hundred KB; this only stops an
 * oversized one sent some other way (Vercel refuses bodies over 4.5 MB). */
const MAX_RECEIPT_LENGTH = 3_000_000;
/** One stock update per item: a long shopping list over a slow connection
 * outlasts the app-wide 20 seconds. */
const PURCHASE_TX_OPTIONS = { timeout: 60_000 };
const RECEIPT_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

const DETAIL_LOG_FIELDS = ["invoiceNo", "paymentMethod", "isPaid"] as const;

/** A problem with the request itself, reported to the user as a 400. */
class InputError extends Error {}

function parsePaymentMethod(value: unknown): PurchasePaymentMethod {
  if (typeof value !== "string" || !PAYMENT_METHODS.includes(value)) {
    throw new InputError("Pilih cara bayar: Tunai, Transfer, atau Utang.");
  }
  return value as PurchasePaymentMethod;
}

function parseInvoiceNo(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new InputError("No. nota tidak valid.");
  const trimmed = value.trim();
  if (trimmed.length > MAX_INVOICE_LENGTH) {
    throw new InputError(`No. nota maksimal ${MAX_INVOICE_LENGTH} karakter.`);
  }
  return trimmed || null;
}

function parseReceipt(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > MAX_RECEIPT_LENGTH) {
    throw new InputError("Foto nota terlalu besar.");
  }
  if (!RECEIPT_PATTERN.test(value)) throw new InputError("Foto nota harus berupa gambar.");
  return value;
}

/** Purchase dates are calendar days, stored as midnight UTC (what
 * `new Date("2026-11-30")` gives). Without one: today in Jakarta. */
function parsePurchaseDate(value: unknown): Date {
  if (!value) {
    return new Date(jakartaDay(new Date()));
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new InputError("Tanggal pembelian tidak valid.");
  return date;
}

interface PurchaseLine {
  rawIngredientId: string;
  quantity: number;
  pricePerUnit: number;
  lineTotal: number;
}

function parseLines(value: unknown): PurchaseLine[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InputError("Isi minimal satu barang.");
  }
  return value.map((item) => {
    const quantity = Number(item?.quantity);
    const pricePerUnit = Number(item?.pricePerUnit);
    if (!item?.rawIngredientId || !Number.isFinite(quantity) || quantity <= 0) {
      throw new InputError("Setiap barang harus dipilih dan jumlahnya lebih dari 0.");
    }
    if (!Number.isFinite(pricePerUnit) || pricePerUnit < 0) {
      throw new InputError("Harga barang tidak valid.");
    }
    return {
      rawIngredientId: String(item.rawIngredientId),
      quantity,
      pricePerUnit,
      lineTotal: Math.round(quantity * pricePerUnit),
    };
  });
}

const LIST_INCLUDE = {
  supplierRef: { select: { supplierName: true } },
  // Only whether a photo exists; the image itself is in the detail.
  receipt: { select: { purchaseId: true } },
  items: {
    select: {
      id: true,
      quantity: true,
      lineTotal: true,
      rawIngredient: { select: { id: true, namaBahan: true, satuan: true } },
    },
  },
} satisfies Prisma.PurchaseInclude;

type PurchaseRow = Prisma.PurchaseGetPayload<{ include: typeof LIST_INCLUDE }>;

function serializePurchase(purchase: PurchaseRow) {
  return {
    id: purchase.id,
    supplierId: purchase.supplierId,
    supplier: purchase.supplierRef?.supplierName ?? purchase.supplier,
    purchasedBy: purchase.purchasedBy,
    purchasedAt: purchase.purchasedAt,
    totalPrice: purchase.totalPrice,
    invoiceNo: purchase.invoiceNo,
    paymentMethod: purchase.paymentMethod,
    isPaid: purchase.isPaid,
    paidAt: purchase.paidAt,
    hasReceipt: purchase.receipt !== null,
    createdAt: purchase.createdAt,
    items: purchase.items.map((line) => ({
      id: line.id,
      rawIngredientId: line.rawIngredient.id,
      name: line.rawIngredient.namaBahan,
      unit: line.rawIngredient.satuan,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
    })),
  };
}

function handleError(res: Response, error: unknown, context: string, message: string) {
  if (error instanceof InputError) return res.status(400).json({ message: error.message });
  console.error(`${context} error:`, error);
  res.status(500).json({ message });
}

/**
 * GET /api/purchases
 *   ?month=YYYY-MM & search= & supplierId= & status=unpaid|incomplete
 *   & page= & limit=
 *
 * `incomplete` = no invoice number, or payment never recorded. `summary`
 * covers every match, not just the page returned.
 */
export async function getPurchases(req: Request, res: Response) {
  try {
    const { month, supplierId, status } = req.query as Record<string, string | undefined>;
    const search = ((req.query.search as string) ?? "").trim();
    const page = Math.max(1, parseInt((req.query.page as string) ?? "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt((req.query.limit as string) ?? "20", 10) || 20));

    const and: Prisma.PurchaseWhereInput[] = [];
    if (month) {
      const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
      if (!match) throw new InputError("Bulan harus berformat YYYY-MM.");
      // Same month boundaries as the Dashboard, so the totals agree.
      const from = new Date(Number(match[1]), Number(match[2]) - 1, 1);
      const before = new Date(Number(match[1]), Number(match[2]), 1);
      and.push({ purchasedAt: { gte: from, lt: before } });
    }
    if (supplierId) and.push({ supplierId });
    if (status === "unpaid") and.push({ isPaid: false });
    if (status === "incomplete") and.push({ OR: [{ invoiceNo: null }, { paymentMethod: null }] });
    if (search) {
      const contains = { contains: search, mode: "insensitive" as const };
      and.push({
        OR: [
          { supplier: contains },
          { supplierRef: { supplierName: contains } },
          { invoiceNo: contains },
          { items: { some: { rawIngredient: { namaBahan: contains } } } },
        ],
      });
    }
    const where: Prisma.PurchaseWhereInput = { AND: and };

    const [rows, totals, unpaid, unrecordedCount] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: [{ purchasedAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.purchase.aggregate({ where, _count: true, _sum: { totalPrice: true } }),
      prisma.purchase.aggregate({
        where: { AND: [...and, { isPaid: false }] },
        _count: true,
        _sum: { totalPrice: true },
      }),
      prisma.purchase.count({ where: { AND: [...and, { isPaid: null }] } }),
    ]);

    res.json({
      items: rows.map(serializePurchase),
      summary: {
        totalPrice: totals._sum.totalPrice ?? 0,
        unpaidCount: unpaid._count,
        unpaidTotal: unpaid._sum.totalPrice ?? 0,
        // Payment never recorded, so they may or may not still be owed.
        unrecordedCount,
      },
      pagination: {
        page,
        limit,
        total: totals._count,
        totalPages: Math.ceil(totals._count / limit),
      },
    });
  } catch (error) {
    handleError(res, error, "getPurchases", "Gagal memuat riwayat pembelian.");
  }
}

/** GET /api/purchases/:id — one purchase, with its receipt photo. */
export async function getPurchaseById(req: Request, res: Response) {
  try {
    const [purchase, receipt] = await Promise.all([
      prisma.purchase.findUnique({ where: { id: req.params.id }, include: LIST_INCLUDE }),
      prisma.purchaseReceipt.findUnique({ where: { purchaseId: req.params.id } }),
    ]);
    if (!purchase) return res.status(404).json({ message: "Pembelian tidak ditemukan." });
    res.json({ ...serializePurchase(purchase), receiptPhoto: receipt?.image ?? null });
  } catch (error) {
    handleError(res, error, "getPurchaseById", "Gagal memuat pembelian.");
  }
}

/**
 * POST /api/purchases
 * Body: { supplierId, purchasedBy, purchasedAt?, invoiceNo?, paymentMethod,
 *         receiptPhoto?, items: [{ rawIngredientId, quantity, pricePerUnit }] }
 *
 * "New Purchase" — one or more existing ingredients bought from one
 * supplier on one date. Each line goes through applyPurchase()'s
 * weighted-average update and gets its own RawIngredientStockEvent; the
 * Purchase header makes a multi-item buy one browsable event. This is the
 * only way to record a purchase, so purchase totals can't miss any.
 *
 * Cash and transfer are paid on the spot. Credit starts unpaid and is
 * settled later through PATCH.
 */
export async function createPurchase(req: Request, res: Response) {
  try {
    const { supplierId, purchasedBy } = req.body;
    if (typeof supplierId !== "string" || !supplierId) {
      throw new InputError("Pilih supplier dari daftar.");
    }
    if (typeof purchasedBy !== "string" || !purchasedBy) {
      throw new InputError("Nama pencatat wajib diisi.");
    }
    const paymentMethod = parsePaymentMethod(req.body.paymentMethod);
    const invoiceNo = parseInvoiceNo(req.body.invoiceNo);
    const receiptPhoto = parseReceipt(req.body.receiptPhoto);
    const purchasedAt = parsePurchaseDate(req.body.purchasedAt);
    const lines = parseLines(req.body.items);
    const totalPrice = lines.reduce((sum, line) => sum + line.lineTotal, 0);

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new InputError("Supplier tidak ditemukan. Pilih ulang dari daftar.");

    const isPaid = paymentMethod !== "CREDIT";
    const { id } = await prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: {
          supplier: supplier.supplierName,
          supplierId: supplier.id,
          purchasedBy,
          purchasedAt,
          totalPrice,
          invoiceNo,
          paymentMethod,
          isPaid,
          paidAt: isPaid ? purchasedAt : null,
          ...(receiptPhoto ? { receipt: { create: { image: receiptPhoto } } } : {}),
          items: {
            createMany: {
              data: lines.map((line) => ({
                rawIngredientId: line.rawIngredientId,
                quantity: line.quantity,
                pricePerUnit: Math.round(line.pricePerUnit),
                lineTotal: line.lineTotal,
              })),
            },
          },
        },
      });

      await applyPurchase(
        tx,
        lines.map((line) => ({ ...line, totalPrice: line.lineTotal })),
        { purchasedBy, purchasedAt, supplier: supplier.supplierName }
      );

      return created;
    }, PURCHASE_TX_OPTIONS);

    // Read back outside the transaction, which has a time limit.
    const purchase = await prisma.purchase.findUniqueOrThrow({
      where: { id },
      include: LIST_INCLUDE,
    });

    res.status(201).json(serializePurchase(purchase));
  } catch (error) {
    handleError(res, error, "createPurchase", "Gagal menyimpan pembelian.");
  }
}

/**
 * PATCH /api/purchases/:id — OWNER/ADMIN
 * Body: any of { invoiceNo, paymentMethod, isPaid, receiptPhoto }
 *
 * Completes the paperwork of a recorded purchase: settle a credit
 * purchase, or fill in what older ones never had. Items, amounts and date
 * are not editable here, because they have already moved stock and cost.
 */
export async function updatePurchaseDetails(req: Request, res: Response) {
  try {
    const { body } = req;
    const existing = await prisma.purchase.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Pembelian tidak ditemukan." });

    const invoiceNo =
      body.invoiceNo === undefined ? existing.invoiceNo : parseInvoiceNo(body.invoiceNo);
    const paymentMethod =
      body.paymentMethod === undefined
        ? existing.paymentMethod
        : parsePaymentMethod(body.paymentMethod);
    if (body.isPaid !== undefined && typeof body.isPaid !== "boolean") {
      throw new InputError("Status lunas tidak valid.");
    }
    if (body.isPaid !== undefined && !paymentMethod) {
      throw new InputError("Pilih cara bayar terlebih dahulu.");
    }

    let isPaid = existing.isPaid;
    if (paymentMethod === "CREDIT") {
      // Switching to credit means it wasn't paid on the spot after all.
      const keepsStatus = existing.paymentMethod === "CREDIT" ? existing.isPaid : false;
      isPaid = body.isPaid ?? keepsStatus ?? false;
    } else if (paymentMethod) {
      isPaid = true;
    }

    let paidAt = existing.paidAt;
    if (!isPaid) paidAt = null;
    else if (paymentMethod !== "CREDIT") paidAt = existing.purchasedAt;
    else if (!existing.isPaid || existing.paymentMethod !== "CREDIT") paidAt = new Date();

    const receiptPhoto =
      body.receiptPhoto === undefined ? undefined : parseReceipt(body.receiptPhoto);

    const updated = await prisma.$transaction(async (tx) => {
      if (receiptPhoto) {
        await tx.purchaseReceipt.upsert({
          where: { purchaseId: existing.id },
          create: { purchaseId: existing.id, image: receiptPhoto },
          update: { image: receiptPhoto },
        });
      } else if (receiptPhoto === null) {
        await tx.purchaseReceipt.deleteMany({ where: { purchaseId: existing.id } });
      }
      const purchase = await tx.purchase.update({
        where: { id: existing.id },
        data: { invoiceNo, paymentMethod, isPaid, paidAt },
        include: LIST_INCLUDE,
      });

      const changes = diffFields(existing, purchase, DETAIL_LOG_FIELDS);
      if (receiptPhoto !== undefined) {
        changes.push({ field: "receiptPhoto", from: null, to: receiptPhoto ? "diganti" : "dihapus" });
      }
      await logActivity(tx, {
        entityType: "Purchase",
        entityId: purchase.id,
        entityName: `${purchase.supplier} · Rp ${purchase.totalPrice.toLocaleString("id-ID")}`,
        action: "UPDATE",
        changes,
        actorName: req.actorName,
      });
      return purchase;
    });

    res.json(serializePurchase(updated));
  } catch (error) {
    handleError(res, error, "updatePurchaseDetails", "Gagal memperbarui pembelian.");
  }
}
