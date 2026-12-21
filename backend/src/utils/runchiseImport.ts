import { randomUUID } from "crypto";
import prisma from "../prismaClient";
import { deleteImportWithReversal } from "./importStockPosting";

const PREFIX = "runchise-";

/**
 * One Runchise file holds products and options, stored as a SalesImport
 * and an ExtraSalesImport. Both get this same id, which is what ties them
 * together: they are created and deleted as one.
 */
export const newRunchiseImportId = () => `${PREFIX}${randomUUID()}`;

export const isRunchiseImport = (importId: string) => importId.startsWith(PREFIX);

/**
 * Ingredient cost of the options (beans, ice) sold in each Runchise import.
 * Runchise puts an option's price in the product's sales, so its cost must
 * come off the same sales or the profit is overstated.
 */
export async function runchiseOptionCosts(importIds: string[]): Promise<Map<string, number>> {
  const rows = await prisma.extraSalesImportRow.findMany({
    where: { importId: { in: importIds.filter(isRunchiseImport) } },
    select: { importId: true, transaction: { select: { cogsAmount: true } } },
  });
  const costs = new Map<string, number>();
  for (const row of rows) {
    costs.set(row.importId, (costs.get(row.importId) ?? 0) + (row.transaction?.cogsAmount ?? 0));
  }
  return costs;
}

/** Deletes both halves of a Runchise import and gives back their stock. */
export async function deleteRunchiseImport(id: string) {
  await deleteImportWithReversal(
    { OR: [{ salesImportRow: { importId: id } }, { extraSalesImportRow: { importId: id } }] },
    async (tx) => {
      await tx.salesImport.deleteMany({ where: { id } });
      await tx.extraSalesImport.deleteMany({ where: { id } });
    }
  );
}
