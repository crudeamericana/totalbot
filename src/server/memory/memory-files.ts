import "server-only";
import type { FileStore } from "@bettermemory/core";
import type { PrismaClientLike } from "@bettermemory/core/prisma";
import { createMemoryStorage } from "~/server/memory/_utils/create-memory-storage";

const storesByClient = new WeakMap<PrismaClientLike, Promise<FileStore>>();

/** The file store behind Better Memory's scopes, for reading and writing memory files directly. One store is built per Prisma client, because building it runs Better Memory's storage setup. */
export const createMemoryFiles = (
  prisma: PrismaClientLike,
): Promise<FileStore> => {
  const existing = storesByClient.get(prisma);
  if (existing) return existing;
  const created = createMemoryStorage(prisma).then((storage) => storage.files);
  storesByClient.set(prisma, created);
  created.catch(() => storesByClient.delete(prisma));
  return created;
};
