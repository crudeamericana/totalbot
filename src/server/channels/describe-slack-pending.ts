import "server-only";
import type { ChannelLink, PrismaClient } from "~/generated/prisma/client";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { findSlackLinkCode } from "~/server/channels/slack/find-slack-link-code";

/** For a Slack link waiting for its code: who to mention and the code to post (null once it expired); else undefined. */
export const describeSlackPending = async (
  db: PrismaClient,
  input: {
    ownerId: string;
    link: Pick<ChannelLink, "details">;
    now: Date;
  },
): Promise<{ botName: string; code: string | null } | undefined> => {
  const details = channelLinkDetails.safeParse(input.link.details);
  if (
    !details.success ||
    details.data.channel !== "slack" ||
    details.data.slackUserId !== null
  ) {
    return undefined;
  }
  return {
    botName: details.data.botName ?? "your bot",
    code: await findSlackLinkCode(db, input),
  };
};
