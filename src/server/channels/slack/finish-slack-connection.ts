import "server-only";
import type { z } from "zod";
import type { ChannelLink, PrismaClient } from "~/generated/prisma/client";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { composioCall } from "~/server/channels/slack/_utils/composio-call";
import { dropSlackTrigger } from "~/server/channels/slack/_utils/drop-slack-trigger";
import { newestSlackConnection } from "~/server/channels/slack/_utils/newest-slack-connection";
import { readSlackIdentity } from "~/server/channels/slack/_utils/read-slack-identity";
import { findSlackLinkCode } from "~/server/channels/slack/find-slack-link-code";
import { issueSlackLinkCode } from "~/server/channels/slack/issue-slack-link-code";
import { removeSlackConnection } from "~/server/channels/slack/remove-slack-connection";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";

type SlackDetails = Extract<
  z.infer<typeof channelLinkDetails>,
  { channel: "slack" }
>;

const slackDetailsOf = (link: Pick<ChannelLink, "details">) => {
  const parsed = channelLinkDetails.safeParse(link.details);
  return parsed.success && parsed.data.channel === "slack" ? parsed.data : null;
};

/**
 * Links the owner's newest active Slack connection under `authConfigId` (the deployment's): reads the bot, creates the
 * human-messages trigger and saves `ChannelLink`. Slack can't say who connected, so a new link waits for its owner to
 * post `link <code>` (a fresh Slack `LinkCode`); a reconnect in the same workspace replaces that link and keeps its claim.
 */
export const finishSlackConnection = async (
  db: PrismaClient,
  input: { ownerId: string; authConfigId: string; now: Date },
): Promise<{ externalId: string; details: SlackDetails }> => {
  const { ownerId, now } = input;
  const keepCode = async (details: SlackDetails) => {
    const waiting = details.slackUserId === null;
    if (waiting && (await findSlackLinkCode(db, { ownerId, now })) === null) {
      await issueSlackLinkCode(db, { ownerId, now });
    }
  };
  const connectedAccountId = await newestSlackConnection(input);
  const ownLinks = (
    await db.channelLink.findMany({ where: { ownerId, channel: "slack" } })
  ).flatMap((link) => {
    const details = slackDetailsOf(link);
    return details === null ? [] : [{ link, details }];
  });
  // A reload of the callback page finishes the same connection again: a second trigger would answer twice.
  const alreadyLinked = ownLinks.find(
    ({ details }) => details.connectedAccountId === connectedAccountId,
  );
  if (alreadyLinked) {
    await keepCode(alreadyLinked.details);
    return {
      externalId: alreadyLinked.link.externalId,
      details: alreadyLinked.details,
    };
  }

  const identity = await readSlackIdentity({ ownerId, connectedAccountId });
  const existing =
    ownLinks.find(({ details }) => details.teamId === identity.teamId) ?? null;
  const claimedUserId = existing?.details.slackUserId ?? null;
  // Pending ids carry the connection, so they never meet a claimed `<team>:<user>` or another owner's link.
  const externalId =
    claimedUserId === null
      ? `${identity.teamId}:pending:${connectedAccountId}`
      : `${identity.teamId}:${claimedUserId}`;
  const where = {
    channel_externalId: { channel: "slack" as const, externalId },
  };

  const { triggerId } = await composioCall("triggers.create", () =>
    composioClient().triggers.create(
      ownerId,
      "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
      { connectedAccountId, triggerConfig: { is_bot_message: false } },
    ),
  );
  const details: SlackDetails = {
    channel: "slack",
    connectedAccountId,
    triggerId,
    ...identity,
    slackUserId: claimedUserId,
    userName:
      claimedUserId === null ? null : (existing?.details.userName ?? null),
  };
  try {
    await (existing === null
      ? db.channelLink.create({
          data: { ownerId, channel: "slack", externalId, details },
        })
      : db.channelLink.update({
          where: { id: existing.link.id },
          data: { externalId, details },
        }));
  } catch (error) {
    // Whatever failed, this call's trigger has no link; the connection stays so a retry reuses it.
    await dropSlackTrigger(triggerId);
    if (!(error instanceof Error) || uniqueViolation(error) === null) {
      throw error;
    }
    // A concurrent finish for this owner (a double reload) linked first: theirs stands.
    const winner = await db.channelLink.findUnique({ where });
    const stored = winner?.ownerId === ownerId ? slackDetailsOf(winner) : null;
    if (stored === null) throw error;
    await keepCode(stored);
    return { externalId, details: stored };
  }
  if (claimedUserId === null) await issueSlackLinkCode(db, { ownerId, now });

  // Reconnecting replaced the link; its old trigger (and its old connection, unless it is this one) would still answer.
  const replaced = existing?.details ?? null;
  if (replaced !== null && replaced.connectedAccountId === connectedAccountId) {
    if (replaced.triggerId !== triggerId) {
      await dropSlackTrigger(replaced.triggerId);
    }
  } else if (replaced !== null) {
    await removeSlackConnection(replaced).catch(() =>
      log.warn("Old Slack connection left in Composio", {
        connectedAccountId: replaced.connectedAccountId,
      }),
    );
  }
  return { externalId, details };
};
