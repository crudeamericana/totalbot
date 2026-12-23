import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { ChannelTakenError } from "~/server/channels/errors";
import { log } from "~/server/clients/log";

const expired =
  "That code has expired. Open Settings and choose Get a new code.";
const usedUp =
  "That code was already used. Open Settings and choose Get a new code.";
const notAClaim =
  "A code works once, posted as an @mention of the bot followed by link and the code, so this one no longer works. Open Settings and choose Get a new code.";
const linkedElsewhere = new ChannelTakenError("slack").userMessage;

type Sighting =
  | { outcome: "no code" | "another owner's code" }
  | { outcome: "answered"; reply: string };

type Claimant = {
  ownerId: string;
  linkExternalId: string;
  senderId: string;
  senderExternalId: string;
};

/** Names the waiting link after the sender, unless it was disconnected or claimed meanwhile. */
const nameLink = (db: PrismaClient, input: Claimant) =>
  db.$transaction(async (tx) => {
    const link = await tx.channelLink.findUnique({
      where: {
        channel_externalId: {
          channel: "slack",
          externalId: input.linkExternalId,
        },
      },
    });
    const details = channelLinkDetails.safeParse(link?.details);
    if (
      link === null ||
      link.ownerId !== input.ownerId ||
      !details.success ||
      details.data.channel !== "slack" ||
      details.data.slackUserId !== null
    ) {
      return usedUp;
    }
    await tx.channelLink.update({
      where: { id: link.id },
      data: {
        externalId: input.senderExternalId,
        details: { ...details.data, slackUserId: input.senderId },
      },
    });
    return `Connected to <@${input.senderId}>. Mention me any time.`;
  });

/**
 * Slack codes seen in a post on the owner's waiting link. The owner's codes in it are spent first, whatever happens
 * next, so a code that appeared in Slack never works again; only `claim` (a mentioned `link <code>`) links. Whoever
 * posts it first claims, and the reply mentions them so the owner sees who it was.
 */
export const claimSlackLinkCode = async (
  db: PrismaClient,
  input: Claimant & {
    candidates: string[];
    claim: string | undefined;
    now: Date;
  },
): Promise<Sighting> => {
  const codes = await db.linkCode.findMany({
    where: { code: { in: input.candidates }, channel: "slack" },
    select: { code: true, ownerId: true, expiresAt: true },
  });
  const own = codes.filter((code) => code.ownerId === input.ownerId);
  // Every waiting owner's trigger in the workspace sees this message; only the code's owner answers it.
  if (own.length === 0) {
    return { outcome: codes.length === 0 ? "no code" : "another owner's code" };
  }
  const spent = await db.linkCode.deleteMany({
    where: {
      code: { in: own.map((code) => code.code) },
      ownerId: input.ownerId,
    },
  });
  const claimed = own.find((code) => code.code === input.claim);
  const existing = await db.channelLink.findUnique({
    where: {
      channel_externalId: {
        channel: "slack",
        externalId: input.senderExternalId,
      },
    },
    select: { ownerId: true },
  });
  const reply =
    spent.count === 0
      ? usedUp
      : claimed === undefined
        ? notAClaim
        : claimed.expiresAt <= input.now
          ? expired
          : existing !== null && existing.ownerId !== input.ownerId
            ? linkedElsewhere
            : await nameLink(db, input).catch((error: unknown) => {
                // The same Slack account linked to someone between the check above and the update.
                if (error instanceof Error && uniqueViolation(error) !== null)
                  return linkedElsewhere;
                throw error;
              });
  log.info("Slack link code", {
    outcome:
      reply === usedUp
        ? "already used"
        : reply === notAClaim
          ? "spent, not a claim"
          : reply === expired
            ? "expired"
            : reply === linkedElsewhere
              ? "linked elsewhere"
              : "connected",
  });
  return { outcome: "answered", reply };
};
