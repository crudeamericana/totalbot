import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { RunSource } from "~/server/agent/run-source";
import { NotFoundError } from "~/server/errors";

/** A chat turn belongs to the caller's thread (an @name reply too), which must be the owner's; any other turn to the bot's own. */
export const resolveThreadId = async (
  db: PrismaClient,
  bot: { id: string; ownerId: string },
  source: RunSource,
) => {
  if (source.kind === "chat") {
    const thread = await db.thread.findFirst({
      where: { id: source.threadId, bot: { ownerId: bot.ownerId } },
      select: { id: true },
    });
    if (thread === null) throw new NotFoundError("conversation");
    return thread.id;
  }
  const thread = await db.thread.upsert({
    where: { botId: bot.id },
    create: { botId: bot.id },
    update: {},
    select: { id: true },
  });
  return thread.id;
};
