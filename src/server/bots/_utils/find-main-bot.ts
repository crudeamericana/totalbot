import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";

/** The owner's main bot, or null when they have no bots yet and the app sends them to make one. */
export const findMainBot = (
  db: PrismaClient,
  ownerId: string,
): Promise<{ id: string } | null> =>
  db.bot.findFirst({ where: { ownerId, isMain: true }, select: { id: true } });
