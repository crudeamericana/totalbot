import "server-only";
import { createChannelTest } from "~/server/testing/channel-test";

/**
 * The channel test plus a second owner, and the first owner's Slack link waiting for its code in workspace T0EXAMPLE.
 * `slackMessage` is what the Slack module passes on for a post on a waiting link, mention already stripped.
 */
export const createPendingSlackLinkTest = async () => {
  const channelTest = await createChannelTest();
  const { db, ownerId, now, inbound } = channelTest;
  const pendingExternalId = "T0EXAMPLE:pending:ca_example";
  const pendingDetails = {
    channel: "slack",
    connectedAccountId: "ca_example",
    triggerId: "ti_example",
    teamId: "T0EXAMPLE",
    slackUserId: null,
    botUserId: "U0BOT",
    botName: "composio",
    teamName: "Example Team",
    userName: null,
  };

  const seed = async () => {
    await channelTest.seed();
    await db.user.create({
      data: { id: "owner-2", name: "Sam", email: "sam@example.com" },
    });
    await db.channelLink.create({
      data: {
        ownerId,
        channel: "slack",
        externalId: pendingExternalId,
        details: pendingDetails,
      },
    });
  };

  const addCode = (
    value: string,
    owner: string,
    expiresInMilliseconds: number,
  ) =>
    db.linkCode.create({
      data: {
        code: value,
        ownerId: owner,
        channel: "slack",
        expiresAt: new Date(now.getTime() + expiresInMilliseconds),
      },
    });

  const slackMessage = (
    text: string,
    options: {
      sender?: string;
      mentioned?: boolean;
      thread?: string;
      owner?: string;
      externalId?: string;
    } = {},
  ) => {
    const sender = options.sender ?? "U0PERSON";
    const { message, sends } = inbound(text, {
      externalId: options.externalId ?? pendingExternalId,
      ownerId: options.owner ?? ownerId,
    });
    return {
      message: {
        ...message,
        channel: "slack" as const,
        pending: {
          senderId: sender,
          senderExternalId: `T0EXAMPLE:${sender}`,
          thread: options.thread ?? "C0CHANNEL:1765900000.000100",
          mentioned: options.mentioned ?? true,
        },
      },
      sends,
    };
  };

  const slackLink = () =>
    db.channelLink.findFirstOrThrow({ where: { ownerId, channel: "slack" } });

  return {
    ...channelTest,
    seed,
    pendingExternalId,
    pendingDetails,
    addCode,
    slackMessage,
    slackLink,
  };
};
