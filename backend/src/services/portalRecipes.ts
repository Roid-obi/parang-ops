import { PrepIngredientSourceType, Prisma, WorkJobType } from "@prisma/client";
import prisma from "../prismaClient";
import { repackComposition } from "../utils/costing";
import { formatQuantity } from "../utils/portal";

type Tx = Prisma.TransactionClient;

export interface RecipeLine {
  sourceType: PrepIngredientSourceType;
  sourceId: string;
  name: string;
  unit: string;
  unitHint: string | null;
  quantity: number;
}

export interface Recipe {
  id: string;
  name: string;
  outputQty: number;
  outputUnit: string;
  lines: RecipeLine[];
}

const rawLine = (raw: { id: string; namaBahan: string; satuan: string }, quantity: number): RecipeLine => ({
  sourceType: "RAW",
  sourceId: raw.id,
  name: raw.namaBahan,
  unit: raw.satuan,
  unitHint: null,
  quantity,
});

async function loadRepackRecipes(db: Tx, id?: string): Promise<Recipe[]> {
  const items = await db.repackedItem.findMany({
    where: { status: "ACTIVE", id },
    include: {
      sourceIngredient: true,
      ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
    },
    orderBy: { name: "asc" },
  });
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    outputQty: 1,
    outputUnit: "bungkus",
    lines: repackComposition(item).map((part) => rawLine(part.rawIngredient, part.quantity)),
  }));
}

const prepLineInclude = {
  repackedItem: true,
  rawIngredient: true,
  sourcePrepItem: true,
} satisfies Prisma.PrepItemIngredientInclude;

type PrepLine = Prisma.PrepItemIngredientGetPayload<{ include: typeof prepLineInclude }>;

function prepLine({ quantity, repackedItem, rawIngredient, sourcePrepItem }: PrepLine): RecipeLine[] {
  if (repackedItem) {
    return [
      {
        sourceType: "REPACKED",
        sourceId: repackedItem.id,
        name: repackedItem.name,
        unit: "bungkus",
        unitHint: `1 bungkus = ${formatQuantity(repackedItem.packSize)} ${repackedItem.packUnit}`,
        quantity,
      },
    ];
  }
  if (sourcePrepItem) {
    return [
      {
        sourceType: "PREP",
        sourceId: sourcePrepItem.id,
        name: sourcePrepItem.name,
        unit: sourcePrepItem.expectedOutputUnit,
        unitHint: null,
        quantity,
      },
    ];
  }
  return rawIngredient ? [rawLine(rawIngredient, quantity)] : [];
}

/** One line per material, even when a recipe lists it twice. */
function mergeLines(lines: RecipeLine[]): RecipeLine[] {
  const merged = new Map<string, RecipeLine>();
  for (const line of lines) {
    const same = merged.get(line.sourceId);
    if (same) same.quantity += line.quantity;
    else merged.set(line.sourceId, { ...line });
  }
  return [...merged.values()];
}

async function loadPrepRecipes(db: Tx, id?: string): Promise<Recipe[]> {
  const items = await db.prepItem.findMany({
    where: { status: "ACTIVE", ingredients: { some: {} }, id },
    include: { ingredients: { include: prepLineInclude, orderBy: { id: "asc" } } },
    orderBy: { name: "asc" },
  });
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    outputQty: item.expectedOutputQty,
    outputUnit: item.expectedOutputUnit,
    lines: mergeLines(item.ingredients.flatMap(prepLine)),
  }));
}

export async function findRecipe(tx: Tx, type: WorkJobType, id: string): Promise<Recipe | undefined> {
  const [recipe] = type === "PREP" ? await loadPrepRecipes(tx, id) : await loadRepackRecipes(tx, id);
  return recipe;
}

/** Everything the start screen needs: recipes with what is on hand now. */
export async function getJobOptions(type: WorkJobType) {
  const [recipes, raws, packs, preps] = await Promise.all([
    type === "PREP" ? loadPrepRecipes(prisma) : loadRepackRecipes(prisma),
    prisma.rawIngredient.findMany({ select: { id: true, stok: true } }),
    prisma.packedStock.groupBy({ by: ["repackedItemId"], _sum: { stok: true } }),
    prisma.preparedIngredient.findMany({ select: { prepItemId: true, stok: true } }),
  ]);
  const onHand = {
    RAW: new Map<string | null, number>(raws.map((r) => [r.id, r.stok])),
    REPACKED: new Map(packs.map((p) => [p.repackedItemId, p._sum.stok ?? 0])),
    PREP: new Map(preps.map((p) => [p.prepItemId, p.stok])),
  };
  const resultStock = type === "PREP" ? onHand.PREP : onHand.REPACKED;
  return {
    recipes: recipes.map((recipe) => ({
      ...recipe,
      stock: resultStock.get(recipe.id) ?? 0,
      lines: recipe.lines.map((line) => ({
        ...line,
        stock: onHand[line.sourceType].get(line.sourceId) ?? 0,
      })),
    })),
  };
}
