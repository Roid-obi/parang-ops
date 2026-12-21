import { InventoryItemType } from "@prisma/client";
import { Request, Response } from "express";
import prisma from "../prismaClient";
import {
  CountLine,
  createStockOpname,
  getCountSheet,
  StockChangedError,
} from "../services/stockOpname";
import { getCountWarnings } from "../services/stockOpnameWarnings";

const ITEM_TYPES = Object.values(InventoryItemType) as string[];
const MAX_NOTE_LENGTH = 500;
const PAGE_SIZE = 20;

/** GET /api/stock-opnames/sheet — every item to count, with its stock. */
export async function getSheet(_req: Request, res: Response) {
  try {
    const [items, warnings] = await Promise.all([getCountSheet(), getCountWarnings()]);
    res.json({ items, warnings });
  } catch (error) {
    console.error("getSheet error:", error);
    res.status(500).json({ message: "Gagal memuat daftar barang." });
  }
}

/** GET /api/stock-opnames?page= — newest first. */
export async function getStockOpnames(req: Request, res: Response) {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const [items, total] = await Promise.all([
      prisma.stockOpname.findMany({
        orderBy: { countedAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.stockOpname.count(),
    ]);
    res.json({ items, pagination: { page, total, totalPages: Math.ceil(total / PAGE_SIZE) } });
  } catch (error) {
    console.error("getStockOpnames error:", error);
    res.status(500).json({ message: "Gagal memuat riwayat stok opname." });
  }
}

/** GET /api/stock-opnames/:id — one count with every counted item. */
export async function getStockOpnameById(req: Request, res: Response) {
  try {
    const opname = await prisma.stockOpname.findUnique({
      where: { id: req.params.id },
      include: { items: { orderBy: { name: "asc" } } },
    });
    if (!opname) return res.status(404).json({ message: "Stok opname tidak ditemukan." });
    res.json(opname);
  } catch (error) {
    console.error("getStockOpnameById error:", error);
    res.status(500).json({ message: "Gagal memuat stok opname." });
  }
}

/** Null when anything in it is malformed. */
function parseLines(value: unknown): CountLine[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const lines: CountLine[] = [];
  for (const line of value) {
    const { itemType, itemId, counted, expected } = line ?? {};
    const key = `${itemType}:${itemId}`;
    if (
      !ITEM_TYPES.includes(itemType) ||
      typeof itemId !== "string" ||
      typeof counted !== "number" ||
      !Number.isFinite(counted) ||
      counted < 0 ||
      typeof expected !== "number" ||
      seen.has(key)
    ) {
      return null;
    }
    seen.add(key);
    lines.push({ itemType, itemId, counted, expected });
  }
  return lines;
}

/**
 * POST /api/stock-opnames
 * Body: { lines: [{ itemType, itemId, counted, expected }], note? }
 *
 * 409 when an item's stock is no longer `expected`: nothing is saved.
 */
export async function postStockOpname(req: Request, res: Response) {
  try {
    const lines = parseLines(req.body.lines);
    if (!lines) return res.status(400).json({ message: "Data hitungan tidak valid." });
    const note = typeof req.body.note === "string" ? req.body.note.trim() : "";
    if (note.length > MAX_NOTE_LENGTH) {
      return res.status(400).json({ message: `Catatan maksimal ${MAX_NOTE_LENGTH} karakter.` });
    }
    const opname = await createStockOpname({
      lines,
      note: note || null,
      countedBy: req.actorName ?? "Tidak diketahui",
    });
    res.status(201).json(opname);
  } catch (error) {
    if (error instanceof StockChangedError) return res.status(409).json({ message: error.message });
    console.error("postStockOpname error:", error);
    res.status(500).json({ message: "Gagal menyimpan stok opname." });
  }
}
