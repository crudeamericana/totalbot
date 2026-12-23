import { slackLinkCodeOutput } from "./slack-link-code.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { SlackLinkNotWaitingError } from "~/server/channels/errors";
import { requireChannelModule } from "~/server/channels/require-channel-module";
import { issueSlackLinkCode } from "~/server/channels/slack/issue-slack-link-code";

/** A new code for the caller's Slack link that still waits for one, after the last expired. */
export const slackLinkCode = protectedProcedure
  .output(slackLinkCodeOutput)
  .mutation(async ({ ctx }) => {
    requireChannelModule("slack");
    const ownerId = ctx.session.user.id;
    const links = await ctx.db.channelLink.findMany({
      where: { ownerId, channel: "slack" },
      select: { details: true },
    });
    const waiting = links.some((link) => {
      const details = channelLinkDetails.safeParse(link.details);
      return (
        details.success &&
        details.data.channel === "slack" &&
        details.data.slackUserId === null
      );
    });
    if (!waiting) throw new SlackLinkNotWaitingError();
    const code = await issueSlackLinkCode(ctx.db, { ownerId, now: new Date() });
    return { code };
  });
