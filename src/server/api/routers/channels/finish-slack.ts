import { finishSlackOutput } from "./finish-slack.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { describeChannelLink } from "~/server/channels/describe-channel-link";
import { describeSlackPending } from "~/server/channels/describe-slack-pending";
import { ChannelNotSetUpError } from "~/server/channels/errors";
import { requireChannelModule } from "~/server/channels/require-channel-module";

/** Called when Composio sends the caller back to Settings: links the Slack connection they just made, waiting for its code. */
export const finishSlack = protectedProcedure
  .output(finishSlackOutput)
  .mutation(async ({ ctx }) => {
    const { connect } = requireChannelModule("slack");
    if (connect.kind !== "link" || connect.finishLink === undefined) {
      throw new ChannelNotSetUpError("slack");
    }
    const ownerId = ctx.session.user.id;
    const now = new Date();
    const link = await connect.finishLink({ db: ctx.db, ownerId, now });
    return {
      id: "slack" as const,
      connected: describeChannelLink(link),
      pending: await describeSlackPending(ctx.db, { ownerId, link, now }),
    };
  });
