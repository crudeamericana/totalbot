import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "~/env";
import { PrismaClient } from "~/generated/prisma/client";

declare global {
  // Survives dev hot reloads, so each reload does not open a new pool.
  var botstackDb: PrismaClient | undefined;
}

globalThis.botstackDb ??= new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
  log: env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
});

export const db = globalThis.botstackDb;
