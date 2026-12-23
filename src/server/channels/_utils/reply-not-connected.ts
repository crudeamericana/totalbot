import "server-only";
import { channelModules } from "~/modules/channels";
import type { InboundMessage } from "~/modules/channels/types";
import { replyOnceAMinute } from "~/server/channels/_utils/reply-once-a-minute";
import type { RedisStore } from "~/server/clients/redis";

/** Tells a sender who has not connected this channel how to, at most once a minute each. */
export const replyNotConnected = async (
  store: RedisStore,
  message: InboundMessage,
  appUrl: string,
) => {
  const hint =
    channelModules.find((module) => module.id === message.channel)
      ?.connectHint ?? "connect this channel in Settings";
  await replyOnceAMinute(store, message, {
    kind: "not-connected",
    subject: message.externalId,
    text: `To talk to this bot, sign in at ${appUrl} and ${hint}.`,
  });
};
