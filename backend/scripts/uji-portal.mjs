// Uji alur stok portal kerja. Hanya untuk database uji lokal.
// Jalankan servernya dulu, lalu: DATABASE_URL=... API_URL=http://localhost:4978/api node scripts/uji-portal.mjs
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../dist/utils/password.js");

const dbUrl = new URL(process.env.DATABASE_URL ?? "postgresql://kosong/");
if (!["localhost", "127.0.0.1"].includes(dbUrl.hostname) || !/uji/.test(dbUrl.pathname)) {
  console.error("Berhenti: DATABASE_URL harus database uji lokal.");
  process.exit(1);
}
const API = process.env.API_URL;
const db = new PrismaClient();
const run = randomUUID().slice(0, 6);
const password = `Uji-${randomUUID()}`;

let failed = 0;
let passed = 0;
function check(name, actual, expected) {
  const same =
    typeof expected === "number"
      ? Math.abs(actual - expected) < 0.01
      : JSON.stringify(actual) === JSON.stringify(expected);
  if (same) passed++;
  else failed++;
  console.log(`${same ? "lulus" : "GAGAL"}  ${name}${same ? "" : `  (dapat ${JSON.stringify(actual)}, harusnya ${JSON.stringify(expected)})`}`);
}

const tokens = {};
const ids = {};
async function call(who, method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(tokens[who] && { Authorization: `Bearer ${tokens[who]}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
async function must(who, method, path, body) {
  const res = await call(who, method, path, body);
  if (res.status >= 300) throw new Error(`${who} ${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
const key = () => randomUUID();

const ACCOUNTS = {
  owner: ["OWNER", []],
  admin: ["ADMIN", []],
  belanja: ["OPS", ["PURCHASING"]],
  terima: ["OPS", ["RECEIVING"]],
  repack: ["OPS", ["REPACK"]],
  prep: ["OPS", ["PREP"]],
  prep2: ["OPS", ["PREP"]],
  tl: ["OPS", ["SUPERVISOR", "RECEIVING"]],
  rangkap: ["OPS", ["PURCHASING", "RECEIVING"]],
};
for (const [name, [role, tasks]] of Object.entries(ACCOUNTS)) {
  const username = `${name}-${run}`;
  const account = await db.account.create({
    data: { username, displayName: name, role, tasks, passwordHash: await hashPassword(password), mustChangePassword: false },
  });
  ids[name] = account.id;
  tokens[name] = (await must(name, "POST", "/auth/login", { username, password })).token;
}

const category = (await must("owner", "POST", "/inventory-categories", { inventoryType: "Raw Material", name: `Uji ${run}` })).id;
const addRaw = async (name, unit, stok, value) => {
  const raw = await must("owner", "POST", "/ingredients", {
    namaBahan: `${name} ${run}`, satuan: unit, stockPlanned: 1000, pricePerUnit: 10, inventoryCategoryId: category,
    lowStockThreshold: 10, lowStockThresholdUnit: "BASE",
  });
  await db.rawIngredient.update({ where: { id: raw.id }, data: { stok, hargaBeli: value } });
  return raw.id;
};
const milk = await addRaw("Susu", "ml", 10_000, 200_000);
const matcha = await addRaw("Matcha", "gram", 1_000, 900_000);
await db.rawIngredient.update({
  where: { id: milk },
  data: { planningUnit: "karton", weightPerPack: 12_000, weightPerPackUnit: "ml" },
});
const supplier = (await must("owner", "POST", "/suppliers", { supplierName: `Pemasok ${run}`, rawIngredientIds: [milk, matcha] })).id;
const packItem = (await must("owner", "POST", "/repacked-items", {
  name: `Matcha 15g ${run}`, packSize: 15, packUnit: "gram", ingredients: [{ rawIngredientId: matcha, quantity: 15 }],
})).id;
const prepCategory = (await must("owner", "POST", "/prep-categories", { name: `Uji ${run}` })).id;
// Campuran: susu langsung dari stok mentah, matcha dari hasil repack.
const prepItem = (await must("owner", "POST", "/prep-items", {
  name: `Matcha Base ${run}`, prepCategoryId: prepCategory, outputQty: 1000, outputUnit: "ml",
  ingredients: [
    { sourceType: "RAW", rawIngredientId: milk, ingredientId: milk, quantity: 900 },
    { sourceType: "REPACKED", repackedItemId: packItem, ingredientId: packItem, quantity: 4 },
  ],
})).id;

const raw = (id) => db.rawIngredient.findUniqueOrThrow({ where: { id } });
const packs = async () =>
  (await db.packedStock.findMany({ where: { repackedItemId: packItem } })).reduce((s, p) => s + p.stok, 0);
const packValue = async () =>
  (await db.packedStock.findMany({ where: { repackedItemId: packItem } })).reduce((s, p) => s + p.stok * p.costPerPack, 0);
const prepStock = () => db.preparedIngredient.findUnique({ where: { prepItemId: prepItem } });
const waste = (jobId) => db.inventoryAdjustment.findMany({ where: { workJobId: jobId } });

console.log("\nBelanja dan terima barang");
const buy = {
  clientKey: key(), supplierId: supplier, paymentMethod: "CASH", invoiceNo: "N-1", receiptPhoto: "data:image/png;base64,iVBORw0KGgo=",
  items: [
    { rawIngredientId: milk, quantity: 2, lineTotal: 480_000 },
    { rawIngredientId: matcha, quantity: 500, lineTotal: 450_000 },
  ],
};
check("Belanja tanpa foto nota ditolak", (await call("belanja", "POST", "/portal/purchases", { ...buy, receiptPhoto: "" })).status, 400);
const bought = await must("belanja", "POST", "/portal/purchases", buy);
check("Belanja belum menambah stok susu", (await raw(milk)).stok, 10_000);
check("Belanja dikirim dua kali tetap satu", (await must("belanja", "POST", "/portal/purchases", buy)).id, bought.id);
check("Nama pembelanja dari akun", bought.purchasedBy, "belanja");
const seen = (await must("terima", "GET", "/portal/purchases")).items.find((i) => i.id === bought.id);
check("Penerima tidak melihat harga", [seen.totalPrice, seen.items[0].lineTotal], [null, null]);
check("Penerima tidak bisa buka foto nota", (await call("terima", "GET", `/portal/purchases/${bought.id}/receipt`)).status, 403);
const [milkLine, matchaLine] = bought.items;
const receive = (who, id, lines) => call(who, "POST", `/portal/purchases/${id}/receive`, { lines });
check("Jumlah beda tanpa alasan ditolak", (await receive("terima", bought.id, [
  { itemId: milkLine.id, receivedQty: 1.5 }, { itemId: matchaLine.id, receivedQty: 500 }])).status, 400);
check("Barang belum dihitung ditolak", (await receive("terima", bought.id, [{ itemId: milkLine.id, receivedQty: 2 }])).status, 400);
const got = [{ itemId: milkLine.id, receivedQty: 1.5, note: "1 dus penyok" }, { itemId: matchaLine.id, receivedQty: 500 }];
const twice = await Promise.all([receive("terima", bought.id, got), receive("terima", bought.id, got)]);
check("Dua kali tekan Terima dua-duanya dijawab", twice.map((r) => r.status), [200, 200]);
check("Stok susu naik sesuai yang diterima (1,5 karton)", (await raw(milk)).stok, 28_000);
check("Nilai susu naik sesuai yang diterima", (await raw(milk)).hargaBeli, 560_000);
check("Stok matcha naik", (await raw(matcha)).stok, 1_500);
const purchase = await db.purchase.findFirst({ where: { supplierId: supplier } });
check("Riwayat pembelian lama ikut terisi", purchase.totalPrice, 810_000);
const photoOf = async (path) => (await must("owner", "GET", path)).receiptPhoto;
const editPhoto = (who, receiptPhoto) => call(who, "PATCH", `/purchases/${purchase.id}`, { receiptPhoto });
check("Hapus foto nota ditolak, untuk owner juga", [
  (await editPhoto("admin", null)).status, (await editPhoto("owner", "")).status], [400, 400]);
check("Foto nota masih ada", await photoOf(`/purchases/${purchase.id}`), buy.receiptPhoto);
const newPhoto = "data:image/png;base64,AAAA";
check("Ganti foto nota boleh", [(await editPhoto("admin", newPhoto)).status, await photoOf(`/purchases/${purchase.id}`)], [200, newPhoto]);
check("Foto pertama tetap ada di portal", await photoOf(`/portal/purchases/${bought.id}/receipt`), buy.receiptPhoto);
check("Ubah no. nota tanpa menyentuh foto tetap bisa", (await call("admin", "PATCH", `/purchases/${purchase.id}`, { invoiceNo: "N-2" })).status, 200);

const own = await must("rangkap", "POST", "/portal/purchases", { ...buy, clientKey: key() });
check("Menerima belanjaan sendiri ditolak", (await receive("rangkap", own.id, [])).status, 403);
check("Batal tanpa alasan ditolak", (await call("rangkap", "POST", `/portal/purchases/${own.id}/cancel`, {})).status, 400);
await must("rangkap", "POST", `/portal/purchases/${own.id}/cancel`, { reason: "salah supplier" });
check("Batal sebelum diterima tidak mengubah stok", (await raw(milk)).stok, 28_000);
check("Tanggal 10 hari lalu ditolak", (await call("belanja", "POST", "/portal/purchases", {
  ...buy, clientKey: key(), purchasedAt: new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10) })).status, 400);

const wrong = await must("belanja", "POST", "/portal/purchases", { ...buy, clientKey: key(), items: [{ rawIngredientId: milk, quantity: 1, lineTotal: 240_000 }] });
await receive("terima", wrong.id, [{ itemId: wrong.items[0].id, receivedQty: 1 }]);
check("Pembelanja tidak bisa batalkan yang sudah diterima", (await call("belanja", "POST", `/portal/purchases/${wrong.id}/cancel`, { reason: "salah" })).status, 403);
await must("tl", "POST", `/portal/purchases/${wrong.id}/cancel`, { reason: "salah input" });
check("TL batalkan penerimaan: stok kembali", [(await raw(milk)).stok, (await raw(milk)).hargaBeli], [28_000, 560_000]);

console.log("\nRepack");
const start = (who, type, recipeId, plannedQty, amounts, clientKey = key()) => {
  const sources = type === "PREP" ? [milk, packItem] : [matcha];
  const taken = Object.fromEntries(sources.map((id, i) => [id, amounts[i]]));
  return call(who, "POST", "/portal/jobs", { type, recipeId, plannedQty, taken, clientKey });
};
const finish = (who, id, body) => call(who, "POST", `/portal/jobs/${id}/finish`, { returned: {}, ...body });
const issue = (who, id, body) => call(who, "POST", `/portal/jobs/${id}/issues`, { clientKey: key(), ...body });

const doubleKey = key();
const started = await Promise.all([
  start("repack", "REPACK", packItem, 20, [310], doubleKey),
  start("repack", "REPACK", packItem, 20, [310], doubleKey),
]);
const repackJob = started[0].body;
check("Dua kali tekan Mulai jadi satu pekerjaan", started[0].body.id, started[1].body.id);
check("Matcha keluar sekali saja", (await raw(matcha)).stok, 1_190);
check("Bungkus belum bertambah", await packs(), 0);
const matchaInput = repackJob.inputs[0].id;
await issue("repack", repackJob.id, { inputId: matchaInput, quantity: 5, wasteReason: "SPILLED" });
check("Tumpah tidak mengurangi stok dua kali", (await raw(matcha)).stok, 1_190);
check("Tumpah melebihi yang diambil ditolak", (await issue("repack", repackJob.id, { inputId: matchaInput, quantity: 400, wasteReason: "SPILLED" })).status, 400);
check("Selisih besar tanpa alasan ditolak", (await finish("repack", repackJob.id, { output: 19 })).status, 400);
check("Penolakan tidak mengubah stok", (await raw(matcha)).stok, 1_190);
const before = (await raw(matcha)).hargaBeli;
await must("repack", "POST", `/portal/jobs/${repackJob.id}/finish`, { output: 19, returned: { [matchaInput]: 18 } });
await must("repack", "POST", `/portal/jobs/${repackJob.id}/finish`, { output: 19, returned: { [matchaInput]: 18 } });
check("Sisa 18 gram kembali sekali", (await raw(matcha)).stok, 1_208);
check("19 bungkus masuk stok", await packs(), 19);
const repackWaste = await waste(repackJob.id);
check("Waste: 5 tumpah dan 2 selisih timbang", repackWaste.map((w) => w.quantity).sort(), [2, 5]);
const valueAfter = (await raw(matcha)).hargaBeli + (await packValue()) + repackWaste.reduce((s, w) => s + w.cost, 0);
check("Nilai uang matcha tidak hilang (beda pembulatan < 20)", Math.abs(valueAfter - (before + 310 * 900)) < 20, true);

console.log("\nPrep campuran");
check("Tim repack tidak bisa mulai prep", (await start("repack", "PREP", prepItem, 1, [900, 4])).status, 403);
check("Stok kurang ditolak", (await start("prep", "PREP", prepItem, 10, [9_000, 40])).status, 409);
check("Penolakan tidak memotong susu", (await raw(milk)).stok, 28_000);
const prepJob = (await start("prep", "PREP", prepItem, 2, [1_850, 8])).body;
check("Susu keluar dari stok mentah", (await raw(milk)).stok, 26_150);
check("Matcha keluar dari stok repack", await packs(), 11);
check("Hasil prep belum ada", (await prepStock())?.stok ?? 0, 0);
const inputOf = (job, sourceType) => job.inputs.find((i) => i.sourceType === sourceType);
const milkInput = inputOf(prepJob, "RAW");
const packInput = inputOf(prepJob, "REPACKED");
await issue("prep", prepJob.id, { inputId: milkInput.id, quantity: 100, wasteReason: "SPILLED", note: "kesenggol" });
check("Sisa bungkus pecahan ditolak", (await finish("prep", prepJob.id, { output: 1_950, returned: { [packInput.id]: 0.5 } })).status, 400);
check("Hasil jauh dari resep tanpa alasan ditolak", (await finish("prep", prepJob.id, { output: 1_500 })).status, 400);
const done = await must("prep2", "POST", `/portal/jobs/${prepJob.id}/finish`, {
  output: 1_800, reason: "menyusut", returned: { [milkInput.id]: 50, [packInput.id]: 1 },
});
check("Yang menyelesaikan boleh orang prep lain", [done.operatorName, done.finishedBy], ["prep", "prep2"]);
check("Hasil nyata yang masuk stok, bukan angka resep", (await prepStock()).stok, 1_800);
check("Sisa susu dan bungkus kembali", [(await raw(milk)).stok, await packs()], [26_200, 12]);
const log = await db.preparationLog.findFirst({ where: { prepItemId: prepItem }, include: { ingredients: true } });
check("Riwayat prep mencatat bahan yang benar-benar terpakai", log.ingredients.map((i) => i.quantity).sort((a, b) => a - b), [7, 1_700]);
check("Modal hasil prep = bahan terpakai", (await prepStock()).totalCostBasis, log.ingredients.reduce((s, i) => s + i.costAtUse, 0));
check("TL melihat tanda untuk diperiksa", done.flags.length >= 2, true);

check("Tim prep tidak bisa batalkan yang selesai", (await call("prep", "POST", `/portal/jobs/${prepJob.id}/cancel`, { reason: "salah" })).status, 403);
check("Hapus catatan portal lewat pintu lama ditolak", (await call("owner", "DELETE", `/prep-logs/${log.id}`)).status, 409);
const [spill] = await waste(prepJob.id);
check("Hapus waste dari portal ditolak", (await call("tl", "DELETE", `/inventory-adjustments/${spill.id}`)).status, 409);
await must("tl", "POST", `/portal/jobs/${prepJob.id}/cancel`, { reason: "salah pilih resep" });
check("Batal: hasil hilang, bahan kembali, yang tumpah tetap hilang",
  [(await prepStock()).stok, (await raw(milk)).stok, await packs()], [0, 27_900, 19]);
check("Pekerjaan batal tetap tercatat", (await db.workJob.findUnique({ where: { id: prepJob.id } })).cancelReason, "salah pilih resep");

const openJob = (await start("prep", "PREP", prepItem, 1, [900, 4])).body;
await issue("prep", openJob.id, { inputId: inputOf(openJob, "REPACKED").id, quantity: 0.5, wasteReason: "SPILLED" });
await must("prep", "POST", `/portal/jobs/${openJob.id}/cancel`, { reason: "kompor mati" });
check("Batal di tengah: bungkus utuh kembali, yang terbuka jadi waste", [(await raw(milk)).stok, await packs()], [27_900, 18]);
check("Waste bungkus terbuka genap 1 bungkus", (await waste(openJob.id)).reduce((s, w) => s + w.quantity, 0), 15);

const burnt = (await start("prep", "PREP", prepItem, 0.5, [450, 2])).body;
await must("prep", "POST", `/portal/jobs/${burnt.id}/finish`, { output: 0, reason: "gosong" });
check("Gagal total: bahan jadi waste, tanpa hasil", [(await waste(burnt.id)).length >= 2, (await prepStock()).stok], [true, 0]);

const used = (await start("prep", "PREP", prepItem, 1, [900, 4])).body;
await must("prep", "POST", `/portal/jobs/${used.id}/finish`, { output: 1_000 });
check("Memeriksa pekerjaan sendiri ditolak untuk pelaksana", (await call("prep", "POST", `/portal/jobs/${used.id}/check`)).status, 403);
check("TL bisa memeriksa", (await must("tl", "POST", `/portal/jobs/${used.id}/check`)).checkedBy, "tl");
const result = await prepStock();
await must("tl", "POST", "/inventory-adjustments", { category: "WASTE", itemType: "PREPARED", itemId: result.id, quantity: 10, wasteReason: "SPILLED" });
check("Batal ditolak setelah hasilnya terpakai", (await call("tl", "POST", `/portal/jobs/${used.id}/cancel`, { reason: "coba" })).status, 409);

console.log("\nStok opname");
const stillOpen = (await start("repack", "REPACK", packItem, 2, [30])).body;
const sheet = await must("tl", "GET", "/stock-opnames/sheet");
check("Opname mengingatkan pekerjaan yang masih berjalan", sheet.warnings.some((w) => w.includes("Masih dalam proses")), true);
await must("repack", "POST", `/portal/jobs/${stillOpen.id}/finish`, { output: 2 });
const line = (await must("tl", "GET", "/stock-opnames/sheet")).items.find((i) => i.itemId === matcha);
await must("tl", "POST", "/stock-opnames", { lines: [{ itemType: "RAW", itemId: matcha, counted: line.stock - 3, expected: line.stock }] });
check("Batal ditolak setelah barangnya diopname", (await call("tl", "POST", `/portal/jobs/${stillOpen.id}/cancel`, { reason: "coba" })).status, 409);
check("Hasil opname tidak berubah", (await raw(matcha)).stok, line.stock - 3);

console.log("\nHak akses");
const status = async (who, method, path, body) => (await call(who, method, path, body)).status;
check("Prep tidak bisa lihat pembelian, penjualan, log, resep", [
  await status("prep", "GET", "/purchases"), await status("prep", "GET", "/transactions"),
  await status("prep", "GET", "/activity-log"), await status("prep", "GET", "/menus"),
  await status("prep", "GET", "/ingredients")], [403, 403, 403, 403, 403]);
check("Belanja tidak bisa buka portal prep", await status("belanja", "GET", "/portal/jobs?type=PREP"), 403);
check("Prep tidak bisa buka belanja", await status("prep", "GET", "/portal/purchases"), 403);
check("Pelaksana tetap bisa absen", await status("prep", "GET", "/attendance/logs"), 200);
check("TL bisa opname, tidak bisa lihat pembelian", [await status("tl", "GET", "/stock-opnames"), await status("tl", "GET", "/purchases")], [200, 403]);
check("TL bisa lihat minuman terbuang, tidak bisa lihat penjualan", [
  await status("tl", "GET", "/transactions?category=WASTE"), await status("tl", "GET", "/transactions"),
  await status("prep", "GET", "/transactions?category=WASTE"),
  await status("tl", "POST", "/transactions", { category: "SALE" }), await status("tl", "POST", "/menus", {})],
  [200, 403, 403, 403, 403]);
check("Input lama ditutup untuk admin", [
  await status("admin", "POST", "/purchases", {}), await status("admin", "POST", "/prep-logs", {}),
  await status("admin", "POST", "/packed-stocks", {})], [403, 403, 403]);
const jobs = JSON.stringify(await must("prep", "GET", "/portal/jobs?type=PREP"));
check("Data yang dikirim ke tim prep tanpa harga", /cost|harga|price/i.test(jobs), false);
await must("owner", "PUT", `/accounts/${ids.prep2}`, { tasks: ["PREP", "REPACK"] });
check("Owner bisa tambah tugas", await status("prep2", "GET", "/portal/jobs?type=REPACK"), 200);

console.log("\nPlastik sebagai bahan resep repack");
const plastic = await addRaw("Plastik", "pcs", 100, 50_000);
const pack2 = (await must("owner", "POST", "/repacked-items", {
  name: `Matcha 30g ${run}`, packSize: 30, packUnit: "gram",
  ingredients: [{ rawIngredientId: matcha, quantity: 30 }, { rawIngredientId: plastic, quantity: 1 }],
})).id;
check("Fitur spesifikasi kemasan sudah dibuang", await status("admin", "GET", "/portal/manage/packaging"), 404);
const recipe2 = (await must("repack", "GET", "/portal/jobs/options?type=REPACK")).recipes.find((r) => r.id === pack2);
check("Plastik muncul sebagai bahan resep biasa", recipe2.lines.map((line) => [line.sourceType, line.unit, line.quantity]), [["RAW", "gram", 30], ["RAW", "pcs", 1]]);

const job2 = await must("repack", "POST", "/portal/jobs", {
  type: "REPACK", recipeId: pack2, plannedQty: 10, taken: { [matcha]: 300, [plastic]: 12 }, clientKey: key() });
check("Plastik keluar dari stok saat repack dimulai", (await raw(plastic)).stok, 88);
const plasticInput = job2.inputs.find((input) => input.unit === "pcs").id;
const matchaInput2 = job2.inputs.find((input) => input.unit === "gram").id;
await issue("repack", job2.id, { inputId: plasticInput, quantity: 1, wasteReason: "OTHER", note: "plastik sobek" });
check("Plastik terpakai melebihi jumlah kemasan ditolak tanpa keterangan",
  (await finish("repack", job2.id, { output: 9, returned: { [matchaInput2]: 30, [plasticInput]: 0 } })).status, 400);
const impossible = await finish("repack", job2.id, {
  output: 9, reason: "sudah dicek", returned: { [matchaInput2]: 200, [plasticInput]: 9 } });
check("Selisih mustahil tetap ditolak walau ada keterangan", impossible.status, 400);
check("Pesan menunjukkan hitungan matcha", impossible.body.message.includes("diambil 300 − sisa 200 = 100 gram, sedangkan 9 kemasan × 30 = 270 gram"), true);
check("Pesan juga menyebut plastik, termasuk yang terbuang", impossible.body.message.includes("diambil 12 − terbuang 1 − sisa 9 = 2 pcs"), true);
check("Penolakan tidak mengubah stok plastik", (await raw(plastic)).stok, 88);
const unexplained = await finish("repack", job2.id, { output: 9, returned: { [matchaInput2]: 10, [plasticInput]: 2 } });
check("Bahan lebih tanpa keterangan: pesan menyebut hitungan", unexplained.body.message.includes("20 gram") && unexplained.body.message.includes("Timbang ulang atau isi keterangan"), true);
await must("repack", "POST", `/portal/jobs/${job2.id}/finish`, { output: 9, returned: { [matchaInput2]: 30, [plasticInput]: 2 } });
check("Sisa plastik kembali ke stok", (await raw(plastic)).stok, 90);
const job2Records = await db.inventoryAdjustment.findMany({ where: { workJobId: job2.id } });
check("Tidak ada catatan pemakaian terpisah", job2Records.filter((r) => r.category === "USAGE").length, 0);
check("1 plastik sobek tercatat sebagai waste", job2Records.filter((r) => r.category === "WASTE").map((r) => r.quantity), [1]);
const pack2Stock = await db.packedStock.findFirst({ where: { repackedItemId: pack2 }, include: { ingredients: true } });
check("Rincian bungkus berisi matcha dan plastik", pack2Stock.ingredients.map((part) => part.rawIngredientId).sort(), [matcha, plastic].sort());
check("Biaya plastik Rp 500 ikut dalam biaya per bungkus", pack2Stock.ingredients.find((part) => part.rawIngredientId === plastic).costPerPack, 500);
check("9 bungkus 30 g masuk stok", pack2Stock.stok, 9);

console.log("\nManajemen operasional");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const range = `from=${today}&to=${today}`;
check("Akses manajemen repack: tim repack ditolak, TL dan admin boleh", [
  await status("repack", "GET", `/portal/manage/jobs?type=REPACK&${range}`),
  await status("tl", "GET", `/portal/manage/jobs?type=REPACK&${range}`),
  await status("admin", "GET", `/portal/manage/jobs?type=PREP&${range}`)], [403, 200, 200]);
check("Manajemen pembelian hanya owner dan admin", [
  await status("tl", "GET", `/portal/manage/purchases?${range}`), await status("belanja", "GET", `/portal/manage/purchases?${range}`),
  await status("owner", "GET", `/portal/manage/purchases?${range}`)], [403, 403, 200]);
check("Periode tidak valid ditolak", await status("admin", "GET", "/portal/manage/purchases?from=kemarin&to=2026-12-01"), 400);
const managed = (await must("admin", "GET", `/portal/manage/jobs?type=REPACK&${range}`)).items;
const numbered = managed.find((job) => job.id === job2.id);
check("Nomor repack berformat RPK-tanggal-urutan", /^RPK-\d{8}-\d{3}$/.test(numbered?.number ?? ""), true);
check("Nomor repack tidak ada yang kembar", new Set(managed.map((job) => job.number)).size, managed.length);
const managedBuys = (await must("owner", "GET", `/portal/manage/purchases?${range}`)).items;
check("Nomor pembelian berformat PB dan tidak kembar",
  managedBuys.length > 0 && managedBuys.every((b) => /^PB-\d{8}-\d{3}$/.test(b.number)) && new Set(managedBuys.map((b) => b.number)).size === managedBuys.length,
  true);
const numberAgain = (await must("admin", "GET", `/portal/manage/jobs?type=REPACK&${range}`)).items.find((job) => job.id === job2.id).number;
check("Nomor tetap sama saat dibuka lagi", numberAgain, numbered.number);

await must("tl", "POST", `/portal/jobs/${job2.id}/cancel`, { reason: "salah catat" });
check("Repack dibatalkan: plastik terpakai kembali, yang sobek tetap terbuang", (await raw(plastic)).stok, 99);
const afterCancel = await db.inventoryAdjustment.findMany({ where: { workJobId: job2.id } });
check("Setelah dibatalkan hanya waste yang tersisa", afterCancel.map((r) => r.category), ["WASTE"]);

console.log(`\n${passed} lulus, ${failed} gagal`);
await db.$disconnect();
process.exit(failed ? 1 : 0);
