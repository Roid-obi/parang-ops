/**
 * Uji alur stok dari ujung ke ujung lewat API. HANYA untuk database uji:
 * data penjualan dan opname di database itu DIHAPUS.
 *
 *   npm run build
 *   npm start                      (terminal lain, DATABASE_URL ke database uji lokal)
 *   node scripts/uji-stok.mjs
 */
import "dotenv/config";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../dist/utils/password.js");

const dbUrl = new URL(process.env.DATABASE_URL ?? "postgresql://kosong/");
if (!["localhost", "127.0.0.1"].includes(dbUrl.hostname) || !/uji|test/i.test(dbUrl.pathname)) {
  console.error('Berhenti: DATABASE_URL harus database lokal yang namanya memuat "uji" atau "test".');
  process.exit(1);
}

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;
const db = new PrismaClient();
const tag = Date.now().toString(36);
const tokens = {};
let failed = 0;

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "LOLOS" : "GAGAL"}  ${name}${ok ? "" : `\n       dapat ${JSON.stringify(actual)}, harusnya ${JSON.stringify(expected)}`}`);
}

async function call(role, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[role]}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* 204 */ }
  return { status: res.status, data };
}
async function must(method, path, body) {
  const { status, data } = await call("OWNER", method, path, body);
  if (status >= 300) throw new Error(`${method} ${path}: ${status} ${JSON.stringify(data)}`);
  return data;
}

const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const raw = (name) =>
  must("POST", "/ingredients", { namaBahan: `${name} ${tag}`, satuan: "gram", stockPlanned: 1, lowStockThreshold: 1, lowStockThresholdUnit: "BASE" });
let supplier;
const buy = (item, quantity, pricePerUnit) =>
  must("POST", "/purchases", { supplierId: supplier.id, purchasedBy: "uji", paymentMethod: "CASH", purchasedAt: day(0), items: [{ rawIngredientId: item.id, quantity, pricePerUnit }] });
const menu = (name, ingredients) =>
  must("POST", "/menus", { menuName: `${name} ${tag}`, sellingPrice: 30000, ingredients });
const sell = (from, to, rows) =>
  call("OWNER", "POST", "/sales-imports", {
    periodStart: from, periodEnd: to, totalPenjualan: 1, totalLabaKotor: 1, totalProdukTerjual: 1, fileName: "uji",
    rows: rows.map(([m, quantitySold, salesRp, refundQty = 0, refundRp = 0]) => ({ productName: m.menuName, sku: "", quantitySold, salesRp, refundQty, refundRp, quantitySoldPercent: 0, salesPercent: 0, hpp: 0, hppRefund: 0, grossProfitRp: 0 })),
  });
const undo = (imp) => must("DELETE", `/sales-imports/${imp.data.id}`);
const stock = async (item) => {
  const r = await db.rawIngredient.findUnique({ where: { id: item.id } });
  return [r.stok, r.hargaBeli];
};
const packs = async (p) => (await db.packedStock.findUnique({ where: { id: p.id } })).stok;
const cogs = async (m) => (await db.transaction.findFirst({ where: { menuId: m.id }, orderBy: { createdAt: "desc" } })).cogsAmount;
async function count(overrides) {
  const { items } = await must("GET", "/stock-opnames/sheet");
  return must("POST", "/stock-opnames", {
    lines: items.map((i) => ({ itemType: i.itemType, itemId: i.itemId, expected: i.stock, counted: overrides[i.itemId] ?? i.stock })),
  });
}

async function run() {
  await db.transaction.deleteMany();
  await db.salesImport.deleteMany();
  await db.extraSalesImport.deleteMany();
  await db.stockOpname.deleteMany();
  for (const role of ["OWNER", "ADMIN", "OPS"]) {
    const username = `uji${role.toLowerCase()}${tag}`;
    const password = `Uji#${tag}${role}`;
    await db.account.create({ data: { username, displayName: username, role, passwordHash: await hashPassword(password), mustChangePassword: false } });
    tokens[role] = (await call(role, "POST", "/auth/login", { username, password })).data.token;
  }
  supplier = await must("POST", "/suppliers", { supplierName: `Supplier ${tag}`, rawIngredientIds: [] });

  console.log("\n1. Bahan repack");
  const matcha = await raw("Matcha");
  await buy(matcha, 1000, 200);
  const packItem = await must("POST", "/repacked-items", { name: `Pack ${tag}`, packSize: 15, packUnit: "gram", ingredients: [{ rawIngredientId: matcha.id, quantity: 15 }] });
  const pack = await must("POST", "/packed-stocks", { repackedItemId: packItem.id, qty: 20, packedBy: "uji" });
  const matchaMenu = await menu("Matcha", [{ sourceType: "REPACKED", ingredientId: packItem.id, quantity: 1 }]);
  let imp = await sell(day(-40), day(-39), [[matchaMenu, 5, 150000]]);
  check("jual 5: bahan mentah tetap 700 g", await stock(matcha), [700, 140000]);
  check("jual 5: pack 20 jadi 15", await packs(pack), 15);
  check("HPP 5 x 15 g x Rp 200", await cogs(matchaMenu), 15000);
  await undo(imp);
  check("impor dihapus: pack kembali 20", await packs(pack), 20);
  imp = await sell(day(-40), day(-39), [[matchaMenu, 22, 660000]]);
  check("jual 22 dari 20 pack: pack 0", await packs(pack), 0);
  check("2 pack yang tak tercatat diambil dari bahan mentah", await stock(matcha), [670, 134000]);
  await undo(imp);
  check("impor dihapus: semua kembali", [await packs(pack), ...(await stock(matcha))], [20, 700, 140000]);

  console.log("\n2. Pencatatan bersamaan");
  const dobel = await raw("Dobel");
  await Promise.all(Array.from({ length: 5 }, () => buy(dobel, 100, 10)));
  check("5 pembelian @100 bersamaan", await stock(dobel), [500, 5000]);
  const usage = await Promise.all(Array.from({ length: 8 }, () => call("OWNER", "POST", "/inventory-adjustments", { category: "USAGE", itemType: "RAW", itemId: dobel.id, quantity: 100 })));
  check("8 pemakaian @100 dari 500: 5 diterima, 3 ditolak", [usage.filter((u) => u.status === 201).length, (await stock(dobel))[0]], [5, 0]);
  const repack = await Promise.all([1, 2].map(() => call("OWNER", "POST", "/packed-stocks", { repackedItemId: packItem.id, qty: 30, packedBy: "uji" })));
  check("2 repack @30 pack (cukup untuk satu): satu ditolak", [repack.map((r) => r.status).sort(), (await stock(matcha))[0]], [[201, 400], 250]);
  const prep = await raw("Kopi Dobel");
  await buy(prep, 100, 10);
  const prepMenu = await menu("Dobel", [{ sourceType: "RAW", ingredientId: prep.id, quantity: 1 }]);
  const twice = await Promise.all([1, 2].map(() => sell(day(-60), day(-59), [[prepMenu, 10, 1000]])));
  check("file sama dikirim dua kali sekaligus: satu ditolak", [twice.map((r) => r.status).sort(), (await stock(prep))[0]], [[201, 409], 90]);

  console.log("\n3. Stok tidak cukup");
  const gula = await raw("Gula");
  await buy(gula, 100, 20);
  const manis = await menu("Manis", [{ sourceType: "RAW", ingredientId: gula.id, quantity: 10 }]);
  imp = await sell(day(-50), day(-49), [[manis, 50, 1000000]]);
  check("stok berhenti di 0", await stock(gula), [0, 0]);
  check("kekurangan dilaporkan", imp.data.stockPosting.shortages, [{ name: gula.namaBahan, unit: "gram", missing: 400 }]);
  check("HPP tetap penuh (500 g x Rp 20)", await cogs(manis), 10000);
  await undo(imp);
  check("impor dihapus: kembali 100 g, bukan 500 g", await stock(gula), [100, 2000]);
  await must("POST", `/ingredients/${gula.id}/adjustment`, { quantityDelta: -1000, recordedBy: "Nama Palsu", note: "uji" });
  const event = await db.rawIngredientStockEvent.findFirst({ where: { rawIngredientId: gula.id }, orderBy: { createdAt: "desc" } });
  check("penyesuaian mencatat yang benar-benar berubah, atas nama akun", [event.quantityDelta, event.costDelta, event.recordedBy === "Nama Palsu"], [-100, -2000, false]);

  console.log("\n4. HPP dan omzet");
  const kopi = await raw("Kopi");
  await buy(kopi, 1000, 300);
  const americano = await menu("Americano", [{ sourceType: "RAW", ingredientId: kopi.id, quantity: 20 }]);
  const month = day(-100).slice(0, 7);
  const nov = await sell(`${month}-01`, `${month}-28`, [[americano, 10, 250000, 2, 50000]]);
  const detail = async () => (await must("GET", `/sales-imports/${nov.data.id}`)).rows[0];
  check("HPP awal", (await detail()).hpp, 60000);
  await buy(kopi, 800, 500);
  check("HPP tidak berubah setelah harga naik", [(await detail()).hpp, (await detail()).grossProfitRp], [60000, 140000]);
  check("omzet Dashboard sudah dikurangi refund", (await must("GET", `/dashboard?month=${month}`)).kpi.revenue.value, 200000);

  console.log("\n4b. Stok tanpa nilai memakai harga beli");
  const lemon = await raw("Lemon");
  await db.rawIngredient.update({ where: { id: lemon.id }, data: { stok: 500, hargaBeli: 0, pricePerUnit: 100 } });
  const lemonPack = await must("POST", "/repacked-items", { name: `Lemon Pack ${tag}`, packSize: 5, packUnit: "gram", ingredients: [{ rawIngredientId: lemon.id, quantity: 5 }] });
  const lemonPacks = await must("POST", "/packed-stocks", { repackedItemId: lemonPack.id, qty: 20, packedBy: "uji" });
  const prepCategoryId = (await must("POST", "/prep-categories", { name: `Uji ${tag}` })).id;
  const prepItem = (name, ingredients, outputQty) =>
    must("POST", "/prep-items", { name: `${name} ${tag}`, prepCategoryId, outputQty, outputUnit: "ml", ingredients });
  const juice = await prepItem("Lemon Juice", [{ sourceType: "RAW", rawIngredientId: lemon.id, quantity: 10 }], 20);
  const syrup = await prepItem("Lemon Syrup", [{ sourceType: "PREP", sourcePrepItemId: juice.id, quantity: 10 }], 10);
  const syrupStock = await db.preparedIngredient.findUnique({ where: { prepItemId: syrup.id } });
  const setSyrup = (stok, totalCostBasis) => db.preparedIngredient.update({ where: { id: syrupStock.id }, data: { stok, totalCostBasis } });
  const syrupLevel = async () => {
    const r = await db.preparedIngredient.findUnique({ where: { id: syrupStock.id } });
    return [r.stok, r.totalCostBasis];
  };
  await setSyrup(100, 0);
  const syrupMenu = await menu("Lemon Prep", [{ sourceType: "PREPARED", ingredientId: syrupStock.id, quantity: 10 }]);
  const packMenu = await menu("Lemon Bungkus", [{ sourceType: "REPACKED", ingredientId: lemonPack.id, quantity: 1 }]);
  imp = await sell(day(-70), day(-69), [[syrupMenu, 2, 60000], [packMenu, 2, 60000]]);
  check("prep berlapis tanpa nilai: 20 ml x Rp 50 menurut resep", await cogs(syrupMenu), 1000);
  check("bungkus tanpa nilai: 2 x 5 g x Rp 100", await cogs(packMenu), 1000);
  check("nilai stok tidak bertambah dari perkiraan", await syrupLevel(), [80, 0]);
  await undo(imp);
  check("impor dihapus: stok kembali tanpa nilai karangan", [...(await syrupLevel()), await packs(lemonPacks), ...(await stock(lemon))], [100, 0, 20, 400, 0]);
  await setSyrup(100, 1000);
  imp = await sell(day(-70), day(-69), [[syrupMenu, 2, 60000]]);
  check("stok yang punya nilai tetap memakai nilainya sendiri", await cogs(syrupMenu), 200);
  await undo(imp);

  console.log("\n5. Penjualan dan stok opname");
  const before = await sell(day(-20), day(-19), [[americano, 5, 125000]]);
  await count({ [kopi.id]: 800 });
  check("opname kopi 800", (await stock(kopi))[0], 800);
  const late = await sell(day(-10), day(-3), [[americano, 10, 250000]]);
  check("penjualan sebelum opname tidak memotong lagi", (await stock(kopi))[0], 800);
  check("HPP-nya tetap tercatat", (await cogs(americano)) > 0, true);
  await undo(late);
  await undo(before);
  check("menghapus impor sebelum opname tidak menambah stok", (await stock(kopi))[0], 800);
  // Opname dipindah ke 5 hari lalu, pukul 22.00 WIB.
  await db.stockOpname.updateMany({ data: { countedAt: new Date(`${day(-5)}T15:00:00Z`) } });
  const across = await sell(day(-10), day(-3), [[americano, 10, 250000]]);
  check("periode yang memuat hari opname ditolak", [across.status, (await stock(kopi))[0]], [409, 800]);
  const after = await sell(day(-4), day(-3), [[americano, 10, 250000]]);
  check("penjualan setelah opname memotong stok", [after.status, (await stock(kopi))[0]], [201, 600]);

  console.log("\n6. Laporan pergerakan");
  const waste = await raw("Waste");
  await buy(waste, 100, 10);
  await must("POST", "/inventory-adjustments", { category: "USAGE", itemType: "RAW", itemId: waste.id, quantity: 10 });
  await must("POST", `/ingredients/${waste.id}/adjustment`, { quantityDelta: -5, recordedBy: "x", note: "uji" });
  const ledger = await must("GET", `/reports/ingredient-movement/ledger?startDate=${day(-1)}&endDate=${day(1)}&search=${encodeURIComponent(waste.namaBahan)}`);
  check("pemakaian internal muncul sekali", ledger.rows.map((r) => r.type).sort(), ["STOCK_ADJUSTMENT", "USAGE_INTERNAL"]);

  console.log("\n7. Hak akses");
  const reset = (role, path) => call(role, "POST", `${path}/reset`, { confirmationText: "salah" }).then((r) => r.status);
  for (const path of ["/ingredients", "/menus", "/suppliers", "/repacked-items", "/prep-items", "/inventory-categories"]) {
    check(`reset ${path}: OPS dan ADMIN ditolak, OWNER sampai ke konfirmasi`, [await reset("OPS", path), await reset("ADMIN", path), await reset("OWNER", path)], [403, 403, 400]);
  }
  const as = (role, ...args) => call(role, ...args).then((r) => r.status);
  check("OPS tidak bisa hapus impor", await as("OPS", "DELETE", `/sales-imports/${after.data.id}`), 403);
  check("OPS tidak bisa ubah harga menu", await as("OPS", "PUT", `/menus/${americano.id}`, { sellingPrice: 1 }), 403);
  check("OPS tetap bisa melihat menu dan stok", [await as("OPS", "GET", "/menus"), await as("OPS", "GET", "/ingredients")], [200, 200]);
  check("OPS tidak bisa repack lewat jalur lama", await as("OPS", "POST", "/packed-stocks", { repackedItemId: packItem.id, qty: 1, packedBy: "uji" }), 403);
  check("OPS tetap bisa catat pemakaian", await as("OPS", "POST", "/inventory-adjustments", { category: "USAGE", itemType: "RAW", itemId: waste.id, quantity: 1 }), 201);
  check("ADMIN tetap bisa hapus impor", await as("ADMIN", "DELETE", `/sales-imports/${after.data.id}`), 204);

  console.log("\n8. Impor Runchise (produk dan pilihan dalam satu file)");
  const susu = await raw("Susu");
  const beans = await raw("Beans");
  await buy(susu, 1000, 20);
  await buy(beans, 100, 300);
  const latte = await menu("Latte", [{ sourceType: "RAW", ingredientId: susu.id, quantity: 150 }]);
  const bungah = await menu("Bungah Blend", [{ sourceType: "RAW", ingredientId: beans.id, quantity: 20 }]);
  const option = `BUNGAH ${tag}`;
  await must("POST", "/extra-sales/map", { extraName: "Runchise", subExtraName: option, menuId: bungah.id });
  const runchise = (from, to, qty) => ({
    sales: {
      periodStart: from, periodEnd: to, totalPenjualan: 35000 * qty, totalProdukTerjual: qty, fileName: "uji",
      rows: [{ productName: latte.menuName.toUpperCase(), sku: "", quantitySold: qty, salesRp: 35000 * qty, refundQty: 0, refundRp: 0, quantitySoldPercent: 1, salesPercent: 1, hpp: 0, hppRefund: 0, grossProfitRp: 0 }],
    },
    extras: { totalSubExtra: qty, rows: [{ extraName: "Runchise", subExtraName: option, quantity: qty, quantityPercent: 1, salesRp: 0, salesPercent: 0, grossProfitRp: 0, refundQty: 0, refundRp: 0, hpp: 0, hppRefund: 0 }] },
  });
  const sendRunchise = (role, ...args) => call(role, "POST", "/sales-imports/runchise", runchise(...args));
  const levels = async () => [(await stock(susu))[0], (await stock(beans))[0]];
  check("OPS ditolak", [(await sendRunchise("OPS", day(-2), day(-2), 1)).status, await levels()], [403, [1000, 100]]);
  check("periode yang memuat hari opname ditolak", [(await sendRunchise("OWNER", day(-7), day(-3), 1)).status, await levels()], [409, [1000, 100]]);
  const both = await Promise.all([1, 2].map(() => sendRunchise("ADMIN", day(-2), day(-2), 2)));
  check("file sama dikirim dua kali sekaligus: satu ditolak", both.map((r) => r.status).sort(), [201, 409]);
  check("menu dan pilihan memotong stok sekali", await levels(), [700, 60]);
  const first = both.find((r) => r.status === 201).data;
  const firstDetail = await must("GET", `/sales-imports/${first.id}`);
  check("HPP produk dan HPP pilihan", [firstDetail.rows[0].hpp, firstDetail.optionsHpp], [6000, 12000]);
  check("tidak ada yang kurang", first.stockPosting, { posted: 2, unmatched: 0, shortages: [] });
  check("file Majoo untuk hari yang sama ditolak", (await sell(day(-2), day(-2), [[latte, 1, 35000]])).status, 409);
  await must("DELETE", `/extra-sales/${first.id}`);
  check("menghapus satu bagian mengembalikan keduanya", [await levels(), await db.salesImport.count({ where: { id: first.id } })], [[1000, 100], 0]);
  const large = await sendRunchise("OWNER", day(-2), day(-2), 6);
  check("kekurangan bahan pilihan dilaporkan", large.data.stockPosting.shortages, [{ name: beans.namaBahan, unit: "gram", missing: 20 }]);
  await must("DELETE", `/sales-imports/${large.data.id}`);
  check("dihapus: stok kembali seperti semula", await levels(), [1000, 100]);
  const oldMonth = day(-200).slice(0, 7);
  const old = await sendRunchise("OWNER", `${oldMonth}-10`, `${oldMonth}-10`, 1);
  await db.transaction.updateMany({ where: { salesImportRow: { importId: old.data.id } }, data: { cogsAmount: 3000 } });
  await db.transaction.updateMany({ where: { extraSalesImportRow: { importId: old.data.id } }, data: { cogsAmount: 6000 } });
  const board = await must("GET", `/dashboard?month=${oldMonth}`);
  const toHpp = board.sankey?.links ?? board.inventoryFlow?.links ?? [];
  check("HPP Dashboard memuat pilihan", toHpp.filter((l) => l.target === "hpp").reduce((s, l) => s + l.value, 0), 9000);
  const counted = await sendRunchise("OWNER", day(-8), day(-8), 1);
  check("hari sebelum opname: tersimpan, stok tidak dipotong lagi", [counted.status, await levels()], [201, [1000, 100]]);
  check("hari yang belum selesai ditolak", (await sendRunchise("OWNER", day(1), day(1), 1)).status, 400);

  console.log("\n9. Impor Ekstra dari Majoo");
  const extra = await call("OWNER", "POST", "/extra-sales", { periodStart: day(-30), periodEnd: day(-30), totalPenjualan: 0, totalSubExtra: 2, totalRefund: 0, fileName: "uji", rows: runchise("", "", 2).extras.rows });
  check("ekstra tersimpan dan terhubung", [extra.status, extra.data.stockPosting?.posted], [201, 1]);
  await must("DELETE", `/extra-sales/${extra.data.id}`);
}

try {
  await run();
  console.log(failed ? `\n${failed} uji GAGAL` : "\nSemua uji LOLOS");
} catch (error) {
  failed++;
  console.error("\nUji berhenti:", error.message);
} finally {
  await db.$disconnect();
}
process.exitCode = failed ? 1 : 0;
