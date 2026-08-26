import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Master Data and Inventory...");

  const invCatCoffee = await prisma.inventoryCategory.upsert({
    where: { inventoryType_name: { inventoryType: "Raw Material", name: "Coffee Beans" } },
    update: {}, create: { inventoryType: "Raw Material", name: "Coffee Beans" }
  });
  const invCatDairy = await prisma.inventoryCategory.upsert({
    where: { inventoryType_name: { inventoryType: "Raw Material", name: "Dairy" } },
    update: {}, create: { inventoryType: "Raw Material", name: "Dairy" }
  });
  const invCatSyrup = await prisma.inventoryCategory.upsert({
    where: { inventoryType_name: { inventoryType: "Raw Material", name: "Syrup & Flavoring" } },
    update: {}, create: { inventoryType: "Raw Material", name: "Syrup & Flavoring" }
  });
  
  const prodCatCoffee = await prisma.productCategory.upsert({
    where: { name: "Coffee" }, update: {}, create: { name: "Coffee" }
  });
  const prodCatNonCoffee = await prisma.productCategory.upsert({
    where: { name: "Non-Coffee" }, update: {}, create: { name: "Non-Coffee" }
  });

  const prepCatSyrup = await prisma.prepCategory.upsert({
    where: { name: "Syrups" }, update: {}, create: { name: "Syrups" }
  });
  const prepCatColdBrew = await prisma.prepCategory.upsert({
    where: { name: "Cold Brew" }, update: {}, create: { name: "Cold Brew" }
  });

  async function upsertRaw(name: string, satuan: string, catId: string) {
    let raw = await prisma.rawIngredient.findFirst({ where: { namaBahan: name } });
    if (!raw) {
      raw = await prisma.rawIngredient.create({
        data: {
          namaBahan: name,
          satuan,
          inventoryCategoryId: catId,
          stockPlanned: 100,
          stok: 50,
          hargaBeli: 2500000,
          lowStockThreshold: 10,
        }
      });
      await prisma.rawIngredientStockEvent.create({
        data: {
          rawIngredientId: raw.id,
          type: "ADJUSTMENT",
          quantityDelta: 50,
          costDelta: 0,
          recordedBy: "Seeder"
        }
      });
    }
    return raw;
  }
  
  const rawArabica = await upsertRaw("Arabica House Blend", "g", invCatCoffee.id);
  const rawMilk = await upsertRaw("Fresh Milk", "ml", invCatDairy.id);
  const rawVanilla = await upsertRaw("Vanilla Syrup Base", "ml", invCatSyrup.id);

  async function upsertRepacked(name: string, rawId: string, packSize: number) {
    let ri = await prisma.repackedItem.findFirst({ where: { name, sourceIngredientId: rawId, packSize } });
    if (!ri) {
      ri = await prisma.repackedItem.create({
        data: { name, sourceIngredientId: rawId, packSize }
      });
    }
    return ri;
  }
  const repArabica500 = await upsertRepacked("Arabica 500g", rawArabica.id, 500);
  const repMilk1L = await upsertRepacked("Milk 1L", rawMilk.id, 1000);
  const repVanilla1L = await upsertRepacked("Vanilla Base 1L", rawVanilla.id, 1000);

  async function upsertPrepItem(name: string, catId: string, repackedId: string) {
    let pi = await prisma.prepItem.findUnique({ where: { prepCategoryId_name: { prepCategoryId: catId, name } } });
    if (!pi) {
      pi = await prisma.prepItem.create({
        data: {
          name,
          prepCategoryId: catId,
          ingredients: {
            create: { repackedItemId: repackedId }
          }
        }
      });
    }
    return pi;
  }
  const prepHouseVanilla = await upsertPrepItem("House Vanilla Syrup", prepCatSyrup.id, repVanilla1L.id);
  const prepColdBrew = await upsertPrepItem("House Cold Brew", prepCatColdBrew.id, repArabica500.id);

  async function upsertPrepIngredient(name: string, prepItemId: string, satuan: string) {
    let pi = await prisma.preparedIngredient.findUnique({ where: { prepItemId } });
    if (!pi) {
      pi = await prisma.preparedIngredient.create({
        data: {
          name,
          prepItemId,
          satuan,
          stok: 10,
          totalCostBasis: 500000,
          assignedStaff: "Budi",
          stockCategory: "Syrups"
        }
      });
    }
    return pi;
  }
  const invPrepVanilla = await upsertPrepIngredient("House Vanilla Syrup", prepHouseVanilla.id, "ml");
  const invPrepColdBrew = await upsertPrepIngredient("House Cold Brew", prepColdBrew.id, "ml");

  async function createPackedStock(code: string, repackedId: string, rawId: string, name: string, weight: number, unit: string) {
    let ps = await prisma.packedStock.findUnique({ where: { stockCode: code } });
    if (!ps) {
      ps = await prisma.packedStock.create({
        data: {
          stockCode: code,
          repackedItemId: repackedId,
          sourceIngredientId: rawId,
          packName: name,
          weightPerPack: weight,
          weightUnit: unit,
          stok: 20,
          qtyProduced: 20,
          costPerPack: 50000,
          packedBy: "Seeder",
          packedAt: new Date()
        }
      });
    }
    return ps;
  }
  const packedMilk = await createPackedStock("PK-MLK-01", repMilk1L.id, rawMilk.id, "Milk 1L", 1000, "ml");
  const packedArabica = await createPackedStock("PK-ARB-01", repArabica500.id, rawArabica.id, "Arabica 500g", 500, "g");

  let menuLatte = await prisma.menu.findFirst({ where: { menuName: "Iced Vanilla Latte" } });
  if (!menuLatte) {
    menuLatte = await prisma.menu.create({
      data: {
        menuName: "Iced Vanilla Latte",
        productCategoryId: prodCatCoffee.id,
        sellingPrice: 45000,
        totalCogs: 15000,
        majooSku: "SKU-LAT-01",
        ingredients: {
          create: [
            { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 },
            { sourceType: "PACKED", packedStockId: packedMilk.id, quantity: 150, costAtUse: 4000 },
            { sourceType: "PREPARED", preparedIngredientId: invPrepVanilla.id, quantity: 20, costAtUse: 3000 }
          ]
        }
      }
    });
  }

  let menuAmericano = await prisma.menu.findFirst({ where: { menuName: "Hot Americano" } });
  if (!menuAmericano) {
    menuAmericano = await prisma.menu.create({
      data: {
        menuName: "Hot Americano",
        productCategoryId: prodCatCoffee.id,
        sellingPrice: 30000,
        totalCogs: 5000,
        majooSku: "SKU-AMC-01",
        ingredients: {
          create: [
            { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
          ]
        }
      }
    });
  }

  console.log("Dummy data seeded successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
