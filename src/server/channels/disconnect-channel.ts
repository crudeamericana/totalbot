import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { removeSlackConnection } from "~/server/channels/slack/remove-slack-connection";
import { releaseSharedLine } from "~/server/clients/photon/release-shared-line";

/**
 * Removes the owner's links for `channel`, each after its service side is gone (Slack's trigger and connection,
 * iMessage's shared line), so a failed service call keeps the link to retry. Returns how many it removed.
 */
export const disconnectChannel = async (
  db: PrismaClient,
  input: { ownerId: string; channel: ChannelId },
): Promise<number> => {
  const links = await db.channelLink.findMany({
    where: { ownerId: input.ownerId, channel: input.channel },
  });
  for (const link of links) {
    const details = channelLinkDetails.safeParse(link.details);
    if (details.success && details.data.channel === "slack") {
      await removeSlackConnection(details.data);
    }
    if (details.success && details.data.channel === "imessage") {
      await releaseSharedLine(details.data.assignmentId);
    }
    await db.channelLink.delete({ where: { id: link.id } });
  }
  return links.length;
};
