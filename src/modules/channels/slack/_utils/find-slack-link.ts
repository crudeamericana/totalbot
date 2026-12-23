import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";

/** The owner's Slack link for one Composio connection, with its details; null when there is none. */
export const findSlackLink = async (
  db: PrismaClient,
  input: { ownerId: string; connectedAccountId: string },
) => {
  // Fetched per owner and matched here: a JSON path filter isn't portable across Postgres and PGlite.
  const links = await db.channelLink.findMany({
    where: { ownerId: input.ownerId, channel: "slack" },
  });
  for (const link of links) {
    const parsed = channelLinkDetails.safeParse(link.details);
    if (
      parsed.success &&
      parsed.data.channel === "slack" &&
      parsed.data.connectedAccountId === input.connectedAccountId
    ) {
      return { externalId: link.externalId, details: parsed.data };
    }
  }
  return null;
};
