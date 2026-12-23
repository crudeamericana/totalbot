import "server-only";
import { z } from "zod";

import type { PrismaClient } from "~/generated/prisma/client";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";
import { BotBusyError, NotFoundError } from "~/server/errors";
import { encodeMemoryId } from "~/server/memory/_utils/encode-memory-id";
import { TriggerDeleteFailedError } from "~/server/triggers/errors";

const notFoundStatusSchema = z.object({ status: z.literal(404) });

/**
 * Deletes one of the owner's bots. External resources do not cascade, so its Composio triggers go
 * first (a 404 counts as gone); then its memory, its row (the rest cascades) and, if it was the main
 * bot, the promotion of the oldest remaining bot, in one transaction. Refused while it is working.
 */
export const removeBot = async (
  db: PrismaClient,
  input: { botId: string; ownerId: string; now: Date },
): Promise<{ id: string; nextBotId: string | null }> => {
  const bot = await db.bot.findFirst({
    where: { id: input.botId, ownerId: input.ownerId },
    select: {
      id: true,
      name: true,
      isMain: true,
      triggerSubscriptions: { select: { name: true, composioTriggerId: true } },
    },
  });
  if (bot === null) throw new NotFoundError("bot");
  const running = await db.run.findMany({
    where: { botId: bot.id, status: "running" },
    select: { status: true, startedAt: true },
  });
  if (running.some((run) => effectiveRunStatus(run, input.now) === "running"))
    throw new BotBusyError(bot.name);

  for (const trigger of bot.triggerSubscriptions) {
    try {
      await composioClient().triggers.delete(trigger.composioTriggerId);
    } catch (error) {
      if (!notFoundStatusSchema.safeParse(error).success) {
        log.warn("Composio trigger delete failed", { operation: "removeBot" });
        throw new TriggerDeleteFailedError(trigger.name);
      }
    }
  }

  // Better Memory keeps the bot's files, transcripts and their search entries under its user scope.
  const memoryId = encodeMemoryId(bot.id);
  const others = await db.bot.findMany({
    where: { ownerId: input.ownerId, id: { not: bot.id } },
    select: { id: true, isMain: true },
    orderBy: { createdAt: "asc" },
  });
  const promoted = bot.isMain ? others[0] : undefined;
  await db.$transaction([
    db.bettermemoryFile.deleteMany({
      where: { path: { startsWith: `users/${memoryId}/` } },
    }),
    db.bettermemoryMessage.deleteMany({
      where: { owner: `transcripts/users/${memoryId}/` },
    }),
    db.bettermemoryIndexEntry.deleteMany({
      where: { keys: { path: ["userId"], equals: bot.id } },
    }),
    db.bot.delete({ where: { id: bot.id } }),
    // The main-bot index allows one main per owner, so the promotion follows the delete.
    ...(promoted === undefined
      ? []
      : [
          db.bot.update({ where: { id: promoted.id }, data: { isMain: true } }),
        ]),
  ]);
  const main = promoted ?? others.find((other) => other.isMain) ?? others[0];
  return { id: bot.id, nextBotId: main?.id ?? null };
};
