import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const staffData: Prisma.StaffCreateInput[] = [
    { nickname: "Rena", fullName: "Rena Lestari", position: "BARISTA", employmentType: "FULL_TIME", photoUrl: "" },
    { nickname: "Andi Barista", fullName: "Andi S", position: "BARISTA", employmentType: "PART_TIME", photoUrl: "" },
    { nickname: "Budi", fullName: "Budi", position: "HEAD_BARISTA", employmentType: "FULL_TIME", photoUrl: "" },
    { nickname: "Sari", fullName: "Sari", position: "BARISTA", employmentType: "PART_TIME", photoUrl: "" }
  ];
  for (const s of staffData) {
    const existing = await prisma.staff.findFirst({ where: { nickname: s.nickname } });
    if (!existing) {
      await prisma.staff.create({ data: s });
      console.log(`Seeded staff: ${s.nickname}`);
    }
  }

  const suppliers = [
    { supplierName: "Sumatra Roasters" },
    { supplierName: "Greenfield Dairy" },
    { supplierName: "Lotte Grosir" },
  ];
  for (const s of suppliers) {
    const existing = await prisma.supplier.findFirst({ where: { supplierName: s.supplierName } });
    if (!existing) {
      await prisma.supplier.create({ data: s });
      console.log(`Seeded supplier: ${s.supplierName}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
