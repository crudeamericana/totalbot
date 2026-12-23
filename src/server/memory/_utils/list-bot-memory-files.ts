import "server-only";
import type { PrismaClientLike } from "@bettermemory/core/prisma";
import type { z } from "zod";
import type { memoryFile } from "~/server/api/routers/memory/list.schema";
import { memoryFileLabel } from "~/server/memory/_utils/memory-file-label";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { memoryFolder } from "~/server/memory/memory-folder";

type MemoryFile = z.infer<typeof memoryFile>;

const rankOf = (path: string): number => {
  if (path === "SOUL.md" || path === "USER.md") return 0;
  if (path === "MEMORY.md") return 1;
  if (path.startsWith("memory/")) return 2;
  return 3;
};

const compareFiles = (left: string, right: string): number => {
  const rankDifference = rankOf(left) - rankOf(right);
  if (rankDifference !== 0) return rankDifference;
  return rankOf(left) === 2
    ? right.localeCompare(left)
    : left.localeCompare(right);
};

/**
 * The files the Memory panel shows for a bot: its own and its owner's, without Better Memory's `_sessions` and `_index`.
 * `memory.read` accepts only what this returns.
 */
export const listBotMemoryFiles = async (
  prisma: PrismaClientLike,
  bot: { id: string; ownerId: string },
): Promise<{ thisBot: MemoryFile[]; aboutYou: MemoryFile[] }> => {
  const files = await createMemoryFiles(prisma);
  const listScope = async (scope: "bot" | "owner"): Promise<MemoryFile[]> => {
    const folder = memoryFolder({
      scope,
      botId: bot.id,
      ownerId: bot.ownerId,
    });
    const listed = await files.list(folder);
    if (!listed.ok) throw listed.error;
    return listed.value
      .map((storedPath) => storedPath.slice(folder.length))
      .filter((path) => path !== "" && !path.startsWith("_"))
      .sort(compareFiles)
      .map((path) => ({
        path: `${scope}/${path}`,
        label: memoryFileLabel(path),
      }));
  };
  return {
    thisBot: await listScope("bot"),
    aboutYou: await listScope("owner"),
  };
};
