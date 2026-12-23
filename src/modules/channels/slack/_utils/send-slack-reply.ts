import "server-only";
import { SlackReplyError } from "~/modules/channels/slack/errors";
import { composioClient } from "~/server/clients/composio";
import { splitMessage } from "~/server/clients/photon/split-message";

// Slack truncates a section's markdown past 3000 characters.
const slackReplyLimit = 3000;

/** Posts `text` in a Slack thread (or, without `threadTs`, as a new message) as Composio's bot, on the owner's connection, one message per part in order. */
export const sendSlackReply = async (input: {
  ownerId: string;
  connectedAccountId: string;
  channel: string;
  threadTs?: string;
  text: string;
}): Promise<void> => {
  for (const part of splitMessage(input.text, slackReplyLimit)) {
    const result = await composioClient().tools.execute(
      "SLACKBOT_SEND_MESSAGE",
      {
        userId: input.ownerId,
        connectedAccountId: input.connectedAccountId,
        arguments: {
          channel: input.channel,
          ...(input.threadTs !== undefined && { thread_ts: input.threadTs }),
          markdown_text: part,
        },
        // Composio refuses "latest" without this; the slackbot toolkit has no version pinned here.
        dangerouslySkipVersionCheck: true,
      },
    );
    if (!result.successful) throw new SlackReplyError(result.error);
  }
};
