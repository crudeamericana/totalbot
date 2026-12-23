import "server-only";
import { sendSlackReply } from "~/modules/channels/slack/_utils/send-slack-reply";

/** Messages a person in their DM with the bot: Slack opens it when `channel` is their user id. */
export const sendSlackDirect = (input: {
  ownerId: string;
  connectedAccountId: string;
  slackUserId: string;
  text: string;
}): Promise<void> =>
  sendSlackReply({
    ownerId: input.ownerId,
    connectedAccountId: input.connectedAccountId,
    channel: input.slackUserId,
    text: input.text,
  });
