import { connectSlackOutput } from "./connect-slack.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { ChannelNotSetUpError } from "~/server/channels/errors";
import { requireChannelModule } from "~/server/channels/require-channel-module";

/** Composio's page where the caller connects their Slack. */
export const connectSlack = protectedProcedure
  .output(connectSlackOutput)
  .mutation(async ({ ctx }) => {
    const { connect } = requireChannelModule("slack");
    if (connect.kind !== "link") throw new ChannelNotSetUpError("slack");
    const url = await connect.createLink({
      db: ctx.db,
      ownerId: ctx.session.user.id,
      now: new Date(),
    });
    return { url };
  });
