import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";

/** The owner's newest Slack `LinkCode` that still works at `now`; null when it expired or was spent. */
export const findSlackLinkCode = async (
  db: PrismaClient,
  input: { ownerId: string; now: Date },
): Promise<string | null> => {
  const code = await db.linkCode.findFirst({
    where: {
      ownerId: input.ownerId,
      channel: "slack",
      expiresAt: { gt: input.now },
    },
    orderBy: { expiresAt: "desc" },
    select: { code: true },
  });
  return code?.code ?? null;
};
