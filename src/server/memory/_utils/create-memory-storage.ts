import "server-only";
import {
  prismaStorage,
  type PrismaClientLike,
} from "@bettermemory/core/prisma";
import { memoryLogger } from "~/server/memory/_utils/memory-logger";

/** Better Memory's Postgres storage on the app's database. */
export const createMemoryStorage = (prisma: PrismaClientLike) =>
  prismaStorage(prisma, { dialect: "postgresql", logger: memoryLogger });
