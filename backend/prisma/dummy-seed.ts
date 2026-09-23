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

  async function upsertRepacked(name: string, rawId: string, packSize: number, packUnit: string) {
    let ri = await prisma.repackedItem.findFirst({ where: { name, sourceIngredientId: rawId, packSize } });
    if (!ri) {
      ri = await prisma.repackedItem.create({
        data: {
          name,
          sourceIngredientId: rawId,
          packSize,
          packUnit,
          ingredients: { create: { rawIngredientId: rawId, quantity: packSize } },
        }
      });
    }
    return ri;
  }
  const repArabica500 = await upsertRepacked("Arabica 500g", rawArabica.id, 500, "g");
  const repMilk1L = await upsertRepacked("Milk 1L", rawMilk.id, 1000, "ml");
  const repVanilla1L = await upsertRepacked("Vanilla Base 1L", rawVanilla.id, 1000, "ml");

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

    console.log("Deleting existing menus...");
  await prisma.menu.deleteMany({});


  await prisma.menu.create({
    data: {
      menuName: "Americano",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-AMERICANO",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Sandikala",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-SUSU-SIGNATURE-SANDIKALA",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "AIR MINERAL",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-AIRMN-BTL",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Creamy Matcha",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-NONKOPI-MATCHA-CREAMY",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Apuricano",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MOCTAIL-APURICANO",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Chocolate",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-NONKOPI-CHOCOLATE",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Pepakan",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-MKN-SNACK-PEPAKAN",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Montblanc",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-CLASSIC-MONTBLANC",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "French Fries",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-MKN-SNACK-FRIES",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Arumdalu",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-TEH-MOCTAIL-ARUMDALU",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Dirty Latte",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-DIRTY-LATTE",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Seasonal Filter",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MANUAL-SEASONAL-FILTER-FOREIGN",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Choco Sandikala",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-SIGNATURE-SANDIKALA-CHOCO-002",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Lembayung",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MOCTAIL-LEMBAYUNG",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Sekar Gendis",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-TEH-MOCTAIL-SEKAR-GENDIS",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Exotic Sandikala",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-EXOTIC-SANDIKALA",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Original Kombucha",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-HOMEMADE-KOMBUCHA-ORIGINAL",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Choco Mint",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-NONKOPI-CHOCOLATE-MINT",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Suryo Kencono",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MOCTAIL-SURYOKENCONO",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Vanilla Syrup",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-EXTRA-SYRUP-VANILLA",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Ijo Royo royo",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-TEH-MOCTAIL-IJO-ROYO",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Bungah Waras",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MOCTAIL-BUNGAH-WARAS",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Cold Brew (Local)",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MANUAL-COLD-BREW-LOKAL",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Tahu Walik",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-MKN-SNACK-TAHU-WALIK",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Strawberry Matcha",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-NONKOPI-MATCHA-STRAWBERRY",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "MAGIC",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MAGIC",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Churros",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-MKN-CHURROS",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Ham & cheese",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "BS-CROISSANT-HAM-CHEESE",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Matcha",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-NONKOPI-MATCHA",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Salted Caramel Syrup",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-EXTRA-SALTED-CARAMEL",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Seasonal Filter Ice",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-MANUAL-SEASONAL-FILTER-ICE",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Pitahaya Kombucha",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-HOMEMADE-KOMBUCHA-PITAHAYA",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Almond Croissant",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "BS-CROISSANT-ALMND",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Cinnamon Sugar",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "BS-CROISSANT-CINNAMON-SUGAR",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Split Exspresso",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-ESPRESSO-SPLIT",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Tiramisu",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-SWEET-TREATS-TIRAMISU",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

  await prisma.menu.create({
    data: {
      menuName: "Espresso",
      productCategoryId: prodCatCoffee.id,
      sellingPrice: 30000,
      totalCogs: 5000,
      majooSku: "FNB-KOPI-ESPRESSO-00",
      ingredients: {
        create: [
          { sourceType: "PACKED", packedStockId: packedArabica.id, quantity: 18, costAtUse: 5000 }
        ]
      }
    }
  });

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
