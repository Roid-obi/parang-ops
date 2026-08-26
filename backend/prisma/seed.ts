import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const staffNames = ["Rena", "Andi Barista", "Budi Kitchen", "Sari Night"];
  for (const nickname of staffNames) {
    const existing = await prisma.staff.findFirst({ where: { nickname } });
    if (!existing) {
      await prisma.staff.create({ data: { nickname } });
      console.log(`Seeded staff: ${nickname}`);
    }
  }

  const suppliers = [
    { name: "Sumatra Roasters" },
    { name: "Greenfield Dairy" },
    { name: "Lotte Grosir" },
  ];
  for (const s of suppliers) {
    const existing = await prisma.supplier.findFirst({ where: { name: s.name } });
    if (!existing) {
      await prisma.supplier.create({ data: { ...s, isAdHoc: false } });
      console.log(`Seeded supplier: ${s.name}`);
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
