import prisma from "../prismaClient";

/**
 * Names of the products whose recipe uses each Stock List item, directly
 * or through a repacked item or a (nested) prep item. Items no product
 * uses are left out.
 */
export async function getMenusByIngredient(): Promise<Map<string, string[]>> {
  const composition = { select: { rawIngredientId: true } };
  const [repackedItems, prepItems, menus] = await Promise.all([
    prisma.repackedItem.findMany({
      select: { id: true, sourceIngredientId: true, ingredients: composition },
    }),
    prisma.prepItem.findMany({
      select: {
        id: true,
        ingredients: {
          select: { rawIngredientId: true, repackedItemId: true, sourcePrepItemId: true },
        },
      },
    }),
    prisma.menu.findMany({
      select: {
        menuName: true,
        ingredients: {
          select: {
            rawIngredientId: true,
            repackedItemId: true,
            packedStock: { select: { sourceIngredientId: true, ingredients: composition } },
            preparedIngredient: { select: { prepItemId: true } },
          },
        },
      },
      orderBy: { menuName: "asc" },
    }),
  ]);

  const sourcesOf = (pack: {
    sourceIngredientId: string;
    ingredients: { rawIngredientId: string }[];
  }) =>
    // Packs from before blends existed only know their one source.
    pack.ingredients.length > 0
      ? pack.ingredients.map((part) => part.rawIngredientId)
      : [pack.sourceIngredientId];
  const repackSources = new Map(repackedItems.map((item) => [item.id, sourcesOf(item)]));
  const prepRecipes = new Map(prepItems.map((item) => [item.id, item.ingredients]));

  /** Adds everything a prep item is made of. `visited` stops a recipe
   * that (wrongly) contains itself from looping forever. */
  function addPrep(prepItemId: string, raws: Set<string>, visited: Set<string>) {
    if (visited.has(prepItemId)) return;
    visited.add(prepItemId);
    for (const line of prepRecipes.get(prepItemId) ?? []) {
      if (line.rawIngredientId) raws.add(line.rawIngredientId);
      if (line.repackedItemId) {
        for (const id of repackSources.get(line.repackedItemId) ?? []) raws.add(id);
      }
      if (line.sourcePrepItemId) addPrep(line.sourcePrepItemId, raws, visited);
    }
  }

  const menusByIngredient = new Map<string, string[]>();
  for (const menu of menus) {
    const raws = new Set<string>();
    const visited = new Set<string>();
    for (const line of menu.ingredients) {
      if (line.rawIngredientId) raws.add(line.rawIngredientId);
      if (line.repackedItemId) {
        for (const id of repackSources.get(line.repackedItemId) ?? []) raws.add(id);
      }
      if (line.packedStock) for (const id of sourcesOf(line.packedStock)) raws.add(id);
      if (line.preparedIngredient?.prepItemId) {
        addPrep(line.preparedIngredient.prepItemId, raws, visited);
      }
    }
    for (const id of raws) {
      menusByIngredient.set(id, [...(menusByIngredient.get(id) ?? []), menu.menuName]);
    }
  }
  return menusByIngredient;
}
