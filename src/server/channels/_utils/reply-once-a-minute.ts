import "server-only";
import type { InboundMessage } from "~/modules/channels/types";
import { sendReply } from "~/server/channels/_utils/send-reply";
import { log } from "~/server/clients/log";
import type { RedisStore } from "~/server/clients/redis";

// Long enough that a burst of messages gets one answer, short enough that a retry never meets silence.
const oncePerMilliseconds = 60_000;

/** Sends `text` unless a `kind` reply about `subject` (a sender, or a sender in a thread) went out in the last minute. */
export const replyOnceAMinute = async (
  store: RedisStore,
  message: InboundMessage,
  input: { kind: string; subject: string; text: string },
) => {
  const first = await store
    .setIfAbsent(
      `botstack:${input.kind}:${message.channel}:${input.subject}`,
      "1",
      oncePerMilliseconds,
    )
    // Without Redis, answering again beats leaving the person with no reply.
    .catch(() => true);
  if (!first) {
    log.info("Reply skipped: sent in the last minute", {
      channel: message.channel,
      kind: input.kind,
    });
    return;
  }
  await sendReply(message, input.text);
};
