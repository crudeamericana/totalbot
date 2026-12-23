import "server-only";

import type { PrismaClient } from "~/generated/prisma/client";

/** Sets the owner's read time on a bot's chat to now; a bot or chat that is not theirs is left alone. */
export const markThreadRead = (
  db: PrismaClient,
  input: { botId: string; ownerId: string },
) =>
  db.thread.updateMany({
    where: { botId: input.botId, bot: { ownerId: input.ownerId } },
    data: { readAt: new Date() },
  });
