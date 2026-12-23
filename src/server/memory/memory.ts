import "server-only";
import { betterMemory } from "@bettermemory/core";
import type { PrismaClientLike } from "@bettermemory/core/prisma";
import { memoryPreset } from "~/modules/memory-presets";
import { createMemoryStorage } from "~/server/memory/_utils/create-memory-storage";
import { memoryLogger } from "~/server/memory/_utils/memory-logger";

/** Better Memory on the app's Postgres, with the chosen preset's plugins. */
export const createMemory = async (prisma: PrismaClientLike) =>
  betterMemory({
    storage: await createMemoryStorage(prisma),
    plugins: memoryPreset.plugins,
    logger: memoryLogger,
  });
