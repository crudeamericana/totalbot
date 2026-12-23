import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";

/** Who already holds a Composio trigger id: a bot's subscription, or the Slack channel's own trigger. */
export const triggerHolder = async (
  db: PrismaClient,
  composioTriggerId: string,
): Promise<string | null> => {
  const subscription = await db.triggerSubscription.findUnique({
    where: { composioTriggerId },
    select: { bot: { select: { name: true } } },
  });
  if (subscription) return subscription.bot.name;
  const slackLink = await db.channelLink.findFirst({
    where: {
      channel: "slack",
      details: { path: ["triggerId"], equals: composioTriggerId },
    },
    select: { id: true },
  });
  return slackLink ? "the Slack channel" : null;
};
