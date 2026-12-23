import "server-only";
import { BotstackError } from "~/server/errors";

/** `reason` is Composio's error for the send, for example `not_in_channel`; never message text. */
export class SlackReplyError extends BotstackError {
  readonly _tag = "SlackReplyError";
  readonly trpcCode = "BAD_GATEWAY";
  readonly userMessage =
    "Couldn't send the reply to Slack. Try again in a minute.";

  constructor(reason: string | null) {
    super(`SLACKBOT_SEND_MESSAGE failed: ${reason ?? "no reason given"}`);
  }
}
