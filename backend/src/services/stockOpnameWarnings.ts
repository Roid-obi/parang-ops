import prisma from "../prismaClient";
import { jakartaDay } from "../utils/jakartaDate";

const DAY_MS = 24 * 60 * 60 * 1000;
const dayName = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", timeZone: "Asia/Jakarta" });

/** Things that make a count wrong if they are not settled first. */
export async function getCountWarnings(): Promise<string[]> {
  const yesterday = new Date(Date.now() - DAY_MS);
  const [jobs, waiting, lastImport] = await Promise.all([
    prisma.workJob.findMany({
      where: { status: "IN_PROGRESS" },
      select: { name: true, operatorName: true },
      orderBy: { startedAt: "asc" },
    }),
    prisma.purchaseIntake.findMany({ where: { status: "WAITING" }, select: { supplier: true } }),
    prisma.salesImport.findFirst({ orderBy: { periodEnd: "desc" }, select: { periodEnd: true } }),
  ]);

  const warnings: string[] = [];
  if (!lastImport || jakartaDay(lastImport.periodEnd) < jakartaDay(yesterday)) {
    const until = lastImport ? `baru diimpor sampai ${dayName.format(lastImport.periodEnd)}` : "belum ada";
    warnings.push(
      `Data penjualan ${until}. Impor penjualan sampai ${dayName.format(yesterday)} terlebih dahulu agar bahan yang terjual tidak terhitung sebagai selisih.`
    );
  }
  if (jobs.length > 0) {
    const names = jobs.map((job) => `${job.name} (${job.operatorName})`).join(", ");
    warnings.push(`Masih dalam proses: ${names}. Bahan yang sedang diproses sudah dikurangi dari stok, sehingga tidak perlu dihitung.`);
  }
  if (waiting.length > 0) {
    const names = [...new Set(waiting.map((intake) => intake.supplier))].join(", ");
    warnings.push(`Pembelian dari ${names} belum diterima. Selesaikan penerimaan terlebih dahulu, atau jangan hitung barang tersebut.`);
  }
  return warnings;
}
