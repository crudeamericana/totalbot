import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/generated/prisma/enums";

const codeLifetimeMilliseconds = 10 * 60 * 1000;

/**
 * A new 10-minute `LinkCode` for `channel` that links the sender to `ownerId` when they send it.
 * 12 random bytes are 16 base64url characters, inside Telegram's 64-character start payload limit.
 */
export const createLinkCode = async (input: {
  db: Pick<PrismaClient, "linkCode">;
  ownerId: string;
  channel: ChannelId;
  now: Date;
}): Promise<string> => {
  const code = randomBytes(12).toString("base64url");
  await input.db.linkCode.create({
    data: {
      code,
      ownerId: input.ownerId,
      channel: input.channel,
      expiresAt: new Date(input.now.getTime() + codeLifetimeMilliseconds),
    },
  });
  return code;
};
