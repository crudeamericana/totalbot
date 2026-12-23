import "server-only";
import { Prisma, type PrismaClient } from "~/generated/prisma/client";
import { ChatOutdatedError } from "~/server/channels/errors";
import { NotFoundError } from "~/server/errors";

/**
 * The web chat's thread for one of the caller's bots, created on the first message with the page's chat id.
 * A thread id that belongs to anyone else is a 404, never a way into their conversation.
 */
export const openWebThread = async (
  db: PrismaClient,
  input: { ownerId: string; botId: string; threadId: string },
) => {
  const bot = await db.bot.findFirst({
    where: { id: input.botId, ownerId: input.ownerId },
    select: { id: true, thread: { select: { id: true } } },
  });
  if (bot === null) throw new NotFoundError("bot");
  if (bot.thread?.id === input.threadId) return;
  const taken = await db.thread.findUnique({
    where: { id: input.threadId },
    select: { id: true },
  });
  if (taken !== null) throw new NotFoundError("conversation");
  if (bot.thread !== null) throw new ChatOutdatedError();
  await db.thread
    .create({ data: { id: input.threadId, botId: bot.id } })
    .catch((error: unknown) => {
      // Another tab created the bot's thread first.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ChatOutdatedError();
      throw error;
    });
};
