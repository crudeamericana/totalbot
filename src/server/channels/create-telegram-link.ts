import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { createLinkCode } from "~/server/channels/create-link-code";

/** A `t.me` link that opens the bot with `/start <code>`, for a new `LinkCode` that `claimLinkCode` spends. */
export const createTelegramLink = async (input: {
  db: PrismaClient;
  ownerId: string;
  now: Date;
  botUsername: string;
}): Promise<string> => {
  const code = await createLinkCode({ ...input, channel: "telegram" });
  return `https://t.me/${input.botUsername}?start=${code}`;
};
