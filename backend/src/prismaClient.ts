import { PrismaClient } from "@prisma/client";

// Prevents creating multiple Prisma Client instances during hot-reload in dev
const prisma = new PrismaClient();

export default prisma;
