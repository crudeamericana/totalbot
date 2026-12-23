import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { createLinkCode } from "~/server/channels/create-link-code";

/** A fresh Slack `LinkCode` for the owner's waiting link; their older Slack codes stop working. */
export const issueSlackLinkCode = async (
  db: PrismaClient,
  input: { ownerId: string; now: Date },
): Promise<string> => {
  await db.linkCode.deleteMany({
    where: { ownerId: input.ownerId, channel: "slack" },
  });
  return createLinkCode({ db, ...input, channel: "slack" });
};
