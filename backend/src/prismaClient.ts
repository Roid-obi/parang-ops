import { PrismaClient } from "@prisma/client";

// Prevents creating multiple Prisma Client instances during hot-reload in dev
const prisma = new PrismaClient({
  transactionOptions: {
    // Several interactive transactions across this app (createPrepLog,
    // deletePrepLog, purchases, POS checkout, etc.) chain many
    // sequential reads/writes — each one a full round trip to the
    // database. Prisma's 5000ms default was tuned for a local/low-latency
    // DB; against a real (remote/production) database, network latency
    // alone can add that up past 5s and throw "Transaction already
    // closed" even though nothing is actually wrong. Raised generously
    // here, once, for every $transaction(async (tx) => ...) call in the
    // app, rather than passing options at each call site.
    maxWait: 10000,
    timeout: 20000,
  },
});

export default prisma;
