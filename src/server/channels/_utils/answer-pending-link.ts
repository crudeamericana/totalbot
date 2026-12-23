import "server-only";
import type { InboundMessage } from "~/modules/channels/types";
import { claimSlackLinkCode } from "~/server/channels/_utils/claim-slack-link-code";
import { replyOnceAMinute } from "~/server/channels/_utils/reply-once-a-minute";
import type { HandleInboundDeps } from "~/server/channels/handle-inbound";
import { log } from "~/server/clients/log";

// The line Settings shows after the mention, `link` in any case and the code exactly as `createLinkCode` makes it.
const linkCommand = /^link\s+([\w-]{16})$/i;
// Anything shaped like a code, also inside backticks or other words around it, so a botched post still spends it.
const codeShaped = /(?<![\w-])[\w-]{16}(?![\w-])/g;
const maxCandidates = 20;

/**
 * A post on a link that waits for its code: spends any of the owner's codes in it, claims with a mentioned
 * `link <code>`, else hints how; never a bot turn. Unmentioned posts without a code get no reply.
 */
export const answerPendingLink = async (
  message: InboundMessage,
  pending: NonNullable<InboundMessage["pending"]>,
  deps: Pick<HandleInboundDeps, "db" | "store" | "now">,
): Promise<string | null> => {
  const step = (name: string) =>
    log.info("Channel message", { channel: message.channel, step: name });
  if (message.ownerId === null) return null;
  const claim = pending.mentioned
    ? linkCommand.exec(message.text.trim())?.[1]
    : undefined;
  const candidates = [...new Set(message.text.match(codeShaped) ?? [])].slice(
    0,
    maxCandidates,
  );
  if (candidates.length > 0) {
    const sighting = await claimSlackLinkCode(deps.db, {
      candidates,
      claim,
      ownerId: message.ownerId,
      linkExternalId: message.externalId,
      senderId: pending.senderId,
      senderExternalId: pending.senderExternalId,
      now: deps.now(),
    });
    if (sighting.outcome === "answered") {
      step("link code");
      return sighting.reply;
    }
    if (sighting.outcome === "another owner's code") return null;
  }
  if (!pending.mentioned) return null;
  // Keyed by sender and thread, not owner: every owner waiting in the workspace sees this message, one of them answers.
  const replyOnce = (kind: string, text: string) =>
    replyOnceAMinute(deps.store, message, {
      kind,
      subject: `${pending.senderExternalId}:${pending.thread}`,
      text,
    });
  if (claim !== undefined) {
    step("unknown link code");
    await replyOnce(
      "unknown-link-code",
      "That code isn't valid or has expired. Open Settings and choose Get a new code.",
    );
    return null;
  }
  const sender = await deps.db.channelLink.findUnique({
    where: {
      channel_externalId: {
        channel: message.channel,
        externalId: pending.senderExternalId,
      },
    },
    select: { id: true },
  });
  // Someone already linked has their own bot answering them; a hint in their thread would be noise.
  if (sender !== null) {
    step("waiting for code, sender linked");
    return null;
  }
  step("waiting for code");
  await replyOnce(
    "waiting-for-code",
    "Finish connecting: type @, pick the bot from the list, then send link and the code shown in Settings.",
  );
  return null;
};
