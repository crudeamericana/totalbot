import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { NotFoundError } from "~/server/errors";

/** The thread, if one of the caller's bots owns it; anyone else's looks the same as a missing one. */
export const findOwnedThread = async (
  db: PrismaClient,
  input: { ownerId: string; threadId: string },
) => {
  const thread = await db.thread.findFirst({
    where: { id: input.threadId, bot: { ownerId: input.ownerId } },
    select: { id: true, botId: true },
  });
  if (thread === null) throw new NotFoundError("conversation");
  return thread;
};
