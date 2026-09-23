import { Request, Response } from "express";
import prisma from "../prismaClient";
import { deriveStockStatus } from "../utils/stockStatus";

/**
 * Bulk import for Stock List, fed by the "[TEMPLATE] Input Stock List
 * Parang-Ops.xlsx" workbook (see the frontend's own parser for how the
 * sheet is read).
 *
 * The client sends already-extracted rows; every rule below is
 * re-checked here regardless, since the browser is not a trustworthy
 * validator and this endpoint writes master data.
 *
 * Per the spec, each row is its own transaction — one bad row can't
 * roll back the rows before it, and a 5 000-row file doesn't hold a
 * single long transaction open.
 */

/** Max rows accepted in one request — matches the frontend's own cap. */
const MAX_ROWS = 5000;

/**
 * The template's dropdowns and Category List don't spell everything
 * identically, so a file filled entirely from the supplied template
 * would otherwise fail on pure label formatting. Matching is layered,
 * strictest first, and never guesses when the answer is ambiguous:
 *
 *   1. exact (trimmed, case-insensitive)
 *   2. normalised — "Base Kopi / Powder" ≡ "Base Kopi/Powder"
 *   3. known synonyms — the template's "Non Baku" IS "Non Bahan Baku"
 *   4. trailing parenthetical dropped — "Garnish (Dried Fruit)" →
 *      "Garnish", but ONLY when exactly one category matches, so
 *      "Dapur (Awet)" and "Dapur (Frozen)" can never collapse into
 *      each other
 *
 * Anything still unmatched is a real data problem and is reported.
 */
function normalise(value: string): string {
  return value
    .trim()
    .toLowerCase()
    // "a / b", "a & b", "a - b" all collapse to their unspaced form,
    // which is the only difference between most template labels and
    // their Category List counterparts.
    .replace(/\s*([/&-])\s*/g, "$1")
    .replace(/\s+/g, " ");
}

/** Drops a trailing "(...)" qualifier: "Garnish (Dried Fruit)" →
 * "garnish". Used only as a last resort, and only when unambiguous. */
function withoutQualifier(value: string): string {
  return normalise(value).replace(/\s*\([^)]*\)$/, "").trim();
}

/** Genuine synonyms — differences no amount of normalising bridges.
 * Keyed and valued in normalised form. */
const INVENTORY_TYPE_SYNONYMS: Record<string, string[]> = {
  // The template's Lists sheet offers "Non Baku"; Category List calls
  // the same thing "Non Bahan Baku".
  "non baku": ["non bahan baku"],
  "non bahan baku": ["non baku"],
  "bahan baku": ["baku", "raw material"],
};

/** All spellings a given inventory type could legitimately be written
 * as, normalised, most-specific first. */
function typeCandidates(value: string): string[] {
  const base = normalise(value);
  return [base, ...(INVENTORY_TYPE_SYNONYMS[base] ?? [])];
}

export interface ImportRowInput {
  /** 1-based row number in the sheet, used verbatim in error reports
   * so a person can find the offending line. */
  rowNumber: number;
  inventoryType: string;
  category: string;
  itemName: string;
  baseUnit: string;
  /** Base units in one purchase unit, e.g. 1000 (mL per L). */
  baseUnitNumber?: number | null;
  purchaseUnit?: string | null;
  stockPlanned: number;
  triggerLevel: number;
  /** Which unit the trigger level is expressed in, as typed. */
  triggerLevelUnit?: string | null;
  pricePerUnit: number;
}

interface RowResult {
  rowNumber: number;
  outcome: "imported" | "updated" | "failed";
  error?: string;
}

/**
 * POST /api/ingredients/import
 * Body: { rows: ImportRowInput[] }
 * Returns { imported, updated, failed, results, errors }.
 */
export async function importStockList(req: Request, res: Response) {
  try {
    const rows: ImportRowInput[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ message: "No rows to import." });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({
        message: `Too many rows: ${rows.length}. The limit is ${MAX_ROWS} per import.`,
      });
    }

    // Fetched once rather than per row — the category set is small and
    // doesn't change mid-import.
    const categories = await prisma.inventoryCategory.findMany({
      select: { id: true, inventoryType: true, name: true },
    });
    // Categories grouped by normalised inventory type, so a row can be
    // resolved against one type's list rather than the whole table.
    const byType = new Map<string, typeof categories>();
    for (const c of categories) {
      const key = normalise(c.inventoryType);
      if (!byType.has(key)) byType.set(key, []);
      byType.get(key)!.push(c);
    }
    const typeLabels = [...new Set(categories.map((c) => c.inventoryType))];

    // "Unit Master": every base unit already in use, plus every unit the
    // template's own Lists sheet offers — both its Base Unit list (gram,
    // mL, pcs, buah) and its Purchase Unit list (L, kg, galon, pack,
    // botol, drigen, lusin, roll, batch, slop) — plus the extra spellings
    // found in the manager's own "Track Inventory Kopi Parang" workbook
    // (gr, liter, krat, tabung, dirigen/jerigen, ctn/dus/karton, ons), so
    // that real operational data isn't rejected over a label mismatch. A
    // row's "Unit" can legitimately be either base or purchase unit,
    // since a hand-filled or Majoo-derived sheet often puts the
    // purchase/kemasan unit in the same column.
    const existingUnits = await prisma.rawIngredient.findMany({
      distinct: ["satuan"],
      select: { satuan: true },
    });
    const TEMPLATE_UNITS = [
      "gram",
      "gr",
      "mL",
      "pcs",
      "buah",
      "L",
      "liter",
      "kg",
      "ons",
      "galon",
      "pack",
      "box",
      "sack",
      "carton",
      "ctn",
      "dus",
      "karton",
      "unit",
      "botol",
      "drigen",
      "dirigen",
      "jerigen",
      "krat",
      "tabung",
      "lusin",
      "roll",
      "batch",
      "slop",
    ];
    const allowedUnits = new Set(
      [...existingUnits.map((u) => u.satuan), ...TEMPLATE_UNITS].map((u) =>
        u.trim().toLowerCase()
      )
    );

    const results: RowResult[] = [];

    for (const row of rows) {
      const rowNumber = Number(row.rowNumber) || 0;
      const fail = (error: string) => results.push({ rowNumber, outcome: "failed", error });

      const inventoryType = String(row.inventoryType ?? "").trim();
      const category = String(row.category ?? "").trim();
      const itemName = String(row.itemName ?? "").trim();
      const baseUnit = String(row.baseUnit ?? "").trim();

      if (!itemName) {
        fail("Item Name is required");
        continue;
      }
      if (!inventoryType) {
        fail("Inventory Type is required");
        continue;
      }
      const typeMatch = typeCandidates(inventoryType)
        .map((candidate) => byType.get(candidate))
        .find(Boolean);
      if (!typeMatch) {
        fail(
          `Inventory Type "${inventoryType}" is not registered — known types are: ${typeLabels.join(
            ", "
          )}`
        );
        continue;
      }
      if (!category) {
        fail("Category is required");
        continue;
      }

      // Exact first, then the qualifier-less fallback — and only when
      // that lands on exactly one category, so "Dapur (Awet)" and
      // "Dapur (Frozen)" can never be confused for one another.
      const target = normalise(category);
      let matched = typeMatch.find((c) => normalise(c.name) === target);
      if (!matched) {
        const bare = withoutQualifier(category);
        const loose = typeMatch.filter((c) => withoutQualifier(c.name) === bare);
        if (loose.length === 1) {
          matched = loose[0];
        } else if (loose.length > 1) {
          fail(
            `Category "${category}" is ambiguous under "${inventoryType}" — it could mean ${loose
              .map((c) => `"${c.name}"`)
              .join(" or ")}. Use the exact category name.`
          );
          continue;
        }
      }
      if (!matched) {
        fail(
          `Category "${category}" does not belong to "${inventoryType}" — valid categories are: ${typeMatch
            .map((c) => c.name)
            .join(", ")}`
        );
        continue;
      }

      if (!baseUnit) {
        fail("Unit is required");
        continue;
      }
      if (!allowedUnits.has(baseUnit.toLowerCase())) {
        fail(`Unit "${baseUnit}" is not registered`);
        continue;
      }

      const numeric = (value: unknown, label: string) => {
        const n = Number(value);
        if (value === null || value === undefined || value === "" || !Number.isFinite(n)) {
          return { error: `${label} must be a number` };
        }
        if (n < 0) return { error: `${label} must be 0 or greater` };
        return { value: n };
      };

      const stockPlanned = numeric(row.stockPlanned, "Stock Planned");
      if (stockPlanned.error) {
        fail(stockPlanned.error);
        continue;
      }
      const triggerLevel = numeric(row.triggerLevel, "Trigger Level");
      if (triggerLevel.error) {
        fail(triggerLevel.error);
        continue;
      }
      const price = numeric(row.pricePerUnit, "Price Per Unit");
      if (price.error) {
        fail(price.error);
        continue;
      }

      const purchaseUnit = String(row.purchaseUnit ?? "").trim();
      const baseUnitNumber = Number(row.baseUnitNumber);
      // Only a real conversion factor counts — a purchase unit without
      // one would silently make the whole cost hierarchy divide by 1.
      const hasPackConversion =
        Boolean(purchaseUnit) && Number.isFinite(baseUnitNumber) && baseUnitNumber > 0;

      // Trigger Level is in the Base Unit unless the sheet says
      // otherwise; anything matching the purchase unit is PURCHASE.
      const triggerUnit = String(row.triggerLevelUnit ?? "").trim();
      const lowStockThresholdUnit =
        hasPackConversion && triggerUnit && triggerUnit.toLowerCase() === purchaseUnit.toLowerCase()
          ? "PURCHASE"
          : "BASE";

      try {
        // One transaction per row: the duplicate lookup and the write
        // that depends on it stay consistent with each other, without
        // coupling this row's fate to any other.
        const outcome = await prisma.$transaction(async (tx) => {
          // Duplicate key per spec: item name + category + unit,
          // case-insensitively on the name.
          const existing = await tx.rawIngredient.findFirst({
            where: {
              inventoryCategoryId: matched.id,
              satuan: baseUnit,
              namaBahan: { equals: itemName, mode: "insensitive" },
            },
          });

          const data = {
            namaBahan: itemName,
            inventoryCategoryId: matched.id,
            satuan: baseUnit,
            planningUnit: hasPackConversion ? purchaseUnit : null,
            weightPerPack: hasPackConversion ? baseUnitNumber : null,
            weightPerPackUnit: hasPackConversion ? baseUnit : null,
            stockPlanned: stockPlanned.value!,
            lowStockThreshold: triggerLevel.value!,
            lowStockThresholdUnit: lowStockThresholdUnit as "BASE" | "PURCHASE",
            pricePerUnit: Math.round(price.value!),
          };

          if (existing) {
            await tx.rawIngredient.update({
              where: { id: existing.id },
              data: {
                ...data,
                // `stok` is deliberately NOT touched — actual stock only
                // ever moves through a real Purchase or Adjustment, so an
                // import can't forge it. Status is re-derived against the
                // stock that's really there.
                status: deriveStockStatus(existing.stok, existing.tanggalExpired, undefined),
              },
            });
            return "updated" as const;
          }

          await tx.rawIngredient.create({
            data: { ...data, stok: 0, status: deriveStockStatus(0, null, undefined) },
          });
          return "imported" as const;
        });

        results.push({ rowNumber, outcome });
      } catch (error) {
        fail(error instanceof Error ? error.message : "Failed to save row");
      }
    }

    const imported = results.filter((r) => r.outcome === "imported").length;
    const updated = results.filter((r) => r.outcome === "updated").length;
    const errors = results
      .filter((r) => r.outcome === "failed")
      .map((r) => ({ rowNumber: r.rowNumber, error: r.error ?? "Unknown error" }));

    res.json({ imported, updated, failed: errors.length, errors });
  } catch (error) {
    console.error("importStockList error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to import stock list",
    });
  }
}
