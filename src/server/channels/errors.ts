import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelNames } from "~/server/channels/channel-names";
import { BotstackError, type ErrorAction } from "~/server/errors";

/** The bot's conversation already has another id, so this page's copy of the chat is out of date. */
export class ChatOutdatedError extends BotstackError {
  readonly _tag = "ChatOutdatedError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage =
    "This chat changed in another tab or window. Reload the page to continue.";

  constructor(options: { action?: ErrorAction } = {}) {
    super("chat outdated", options);
  }
}

/** The deployment pruned this channel's module, so Settings can't connect it. */
export class ChannelNotSetUpError extends BotstackError {
  readonly _tag = "ChannelNotSetUpError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage: string;

  constructor(channel: ChannelId) {
    super(`channel ${channel} is not in this app`);
    this.userMessage = `${channelNames[channel]} isn't set up for this app. Run python setup.py again from your downloaded Totalbot folder to add it.`;
  }
}

/** @public A routine has nowhere to send yet: the person has not messaged the bot on `channel` since addresses were saved. */
export class ChannelAddressMissingError extends BotstackError {
  readonly _tag = "ChannelAddressMissingError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage: string;

  constructor(input: { channel: ChannelId; botName: string }) {
    super(`no saved address for ${input.channel}`);
    this.userMessage = `Message ${input.botName} on ${channelNames[input.channel]} once, then this routine can reach you there.`;
  }
}

/** @public Sending to a linked channel failed or can't start; the person fixes it by reconnecting. */
export class ChannelSendFailedError extends BotstackError {
  readonly _tag = "ChannelSendFailedError";
  readonly trpcCode = "BAD_GATEWAY";
  readonly userMessage: string;

  constructor(channel: ChannelId) {
    super(`send to ${channel} failed`);
    this.userMessage = `Couldn't send to ${channelNames[channel]}. Reconnect it in Settings.`;
  }
}

/** The Slack account or phone number already belongs to another owner; `ChannelLink` allows one owner each. */
export class ChannelTakenError extends BotstackError {
  readonly _tag = "ChannelTakenError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  constructor(channel: "slack" | "imessage") {
    super(`${channel} account already linked to another owner`);
    this.userMessage =
      channel === "slack"
        ? "That Slack account is already connected to another account here."
        : "That number is already connected to another account.";
  }
}

export class SlackNotConnectedError extends BotstackError {
  readonly _tag = "SlackNotConnectedError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage =
    "Slack didn't finish connecting. Choose Connect Slack and try again.";

  constructor() {
    super("no active slackbot connection");
  }
}

/** A new Slack code was asked for, but no Slack link waits for one: none exists, or it was claimed meanwhile. */
export class SlackLinkNotWaitingError extends BotstackError {
  readonly _tag = "SlackLinkNotWaitingError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage =
    "No Slack connection is waiting for a code. Reload Settings to see its state.";

  constructor() {
    super("no slack link waiting for a code");
  }
}

/** `missing` names what the identity tools didn't return, for the log; never their output. */
export class SlackIdentityError extends BotstackError {
  readonly _tag = "SlackIdentityError";
  readonly trpcCode = "BAD_GATEWAY";
  readonly userMessage =
    "Couldn't read your Slack account. Choose Connect Slack and try again.";

  constructor(missing: string) {
    super(`slack identity unreadable: ${missing}`);
  }
}

/** `operation` names the Composio call, for example `triggers.create`. */
export class SlackConnectionError extends BotstackError {
  readonly _tag = "SlackConnectionError";
  readonly trpcCode = "BAD_GATEWAY";
  readonly userMessage = "Couldn't reach Slack. Try again in a minute.";

  constructor(operation: string) {
    super(`composio ${operation} failed`);
  }
}
