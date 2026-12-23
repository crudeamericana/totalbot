import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { InboundMessage } from "~/modules/channels/types";
import type { AgentDeps } from "~/server/agent/agent-deps";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import { answerPendingLink } from "~/server/channels/_utils/answer-pending-link";
import { claimLinkCode } from "~/server/channels/_utils/claim-link-code";
import { replyNotConnected } from "~/server/channels/_utils/reply-not-connected";
import { runChannelTurn } from "~/server/channels/_utils/run-channel-turn";
import { saveLinkAddress } from "~/server/channels/_utils/save-link-address";
import { sendReply } from "~/server/channels/_utils/send-reply";
import { resolveOwner } from "~/server/channels/resolve-owner";
import { resolveTargetBot } from "~/server/channels/resolve-target-bot";
import { log } from "~/server/clients/log";
import type { RedisStore } from "~/server/clients/redis";

/**
 * `agentDeps` undefined means the real agent deps; `appUrl` is where a person signs in.
 * `turnDeadlineMilliseconds` defaults to `channelTurnDeadlineMilliseconds`; tests shorten it.
 */
export type HandleInboundDeps = {
  db: PrismaClient;
  store: RedisStore;
  agentDeps?: AgentDeps;
  now: () => Date;
  appUrl: string;
  turnDeadlineMilliseconds?: number;
};

const startCommand = /^\/start\s+(\S+)$/;
// The code alone, as Settings shows it, in case Telegram drops the start payload.
const bareLinkCode = /^[\w-]{16}$/;

/** What to answer a message with; null when it has been answered already or needs no answer. */
const answerOf = async (
  message: InboundMessage,
  deps: HandleInboundDeps,
): Promise<string | null> => {
  if (message.pending !== undefined) {
    return answerPendingLink(message, message.pending, deps);
  }
  const telegramText =
    message.channel === "telegram" ? message.text.trim() : null;
  const claim = (code: string) =>
    claimLinkCode(deps.db, {
      code,
      externalId: message.externalId,
      now: deps.now(),
    });
  const step = (name: string) =>
    log.info("Channel message", { channel: message.channel, step: name });
  const startCode =
    telegramText === null ? undefined : startCommand.exec(telegramText)?.[1];
  if (startCode !== undefined) {
    step("start code");
    return claim(startCode);
  }
  const owner =
    message.ownerId === null
      ? await resolveOwner(deps.db, message)
      : { ownerId: message.ownerId };
  if ("unlinked" in owner) {
    if (telegramText !== null && bareLinkCode.test(telegramText)) {
      step("bare code");
      return claim(telegramText);
    }
    step("not connected");
    await replyNotConnected(deps.store, message, deps.appUrl);
    return null;
  }
  if ("linkId" in owner) {
    // Bookkeeping: a failed save must not replace the person's reply.
    await saveLinkAddress(deps.db, message, owner).catch((error: unknown) =>
      log.warn("Saving channel address failed", {
        channel: message.channel,
        errorTag: error instanceof Error ? error.name : typeof error,
      }),
    );
  }
  const target = await resolveTargetBot(deps.db, {
    ownerId: owner.ownerId,
    text: message.text,
  });
  if (target === null) {
    step("no bot");
    return `Create a bot first at ${deps.appUrl}.`;
  }
  step("turn");
  await message.reply.typing().catch(() => undefined);
  return runChannelTurn(deps, {
    botId: target.botId,
    channel: message.channel,
    text: target.text,
  });
};

/**
 * A verified channel message, after the webhook was acknowledged: links Telegram or Slack, resolves the owner and bot,
 * runs the turn and sends one reply. Every failure ends as a reply, and a failed send is only logged.
 */
export const handleInbound = async (
  message: InboundMessage,
  deps: HandleInboundDeps,
) => {
  const text = await answerOf(message, deps).catch((error: unknown) => {
    log.warn("Channel message failed", {
      channel: message.channel,
      errorTag: error instanceof Error ? error.name : typeof error,
    });
    return userMessageOf(error);
  });
  if (text !== null) await sendReply(message, text);
};
