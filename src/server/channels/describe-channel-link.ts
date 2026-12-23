import "server-only";
import type { ChannelLink } from "~/generated/prisma/client";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";

/** What the Settings card shows for a connection: the account, then what to do with it. */
export const describeChannelLink = (
  link: Pick<ChannelLink, "externalId" | "details">,
): { label: string; detail: string } => {
  const details = channelLinkDetails.safeParse(link.details);
  if (!details.success) return { label: link.externalId, detail: "" };
  switch (details.data.channel) {
    case "slack":
      return details.data.slackUserId === null
        ? {
            label: `Waiting for your code in ${details.data.teamName}`,
            detail:
              "In a Slack channel the bot is in (invite it with /invite first), type @ and pick the bot from Slack's list, then type link and this code. It works once and expires in 10 minutes.",
          }
        : {
            // Slack never says who connected, so the claimant's id is the one sign of who posted the code.
            label: `${details.data.userName ?? `Slack user ${details.data.slackUserId}`} in ${details.data.teamName}`,
            detail:
              "Connected. Invite the bot to a channel with /invite @Composio, then @mention it.",
          };
    case "imessage":
      return {
        label: link.externalId,
        // Shown after every reload: without the first text, Photon refuses the bot's replies.
        detail: `Text your bot at ${details.data.botNumber}. Text it first; it can't text you before you do.`,
      };
    case "telegram":
      return {
        label: details.data.displayName ?? "Your Telegram account",
        detail: "Message your bot any time.",
      };
  }
};
