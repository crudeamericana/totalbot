import { listChannelsOutput } from "./list.schema";
import { channelModules } from "~/modules/channels";
import { protectedProcedure } from "~/server/api/trpc";
import { describeChannelLink } from "~/server/channels/describe-channel-link";
import { describeSlackPending } from "~/server/channels/describe-slack-pending";

/** The channels this app kept, each with the caller's newest connection to it. */
export const list = protectedProcedure
  .output(listChannelsOutput)
  .query(async ({ ctx }) => {
    const links = await ctx.db.channelLink.findMany({
      where: { ownerId: ctx.session.user.id },
      orderBy: { linkedAt: "desc" },
      select: { channel: true, externalId: true, details: true },
    });
    const now = new Date();
    return {
      channels: await Promise.all(
        channelModules.map(async (module) => {
          const link = links.find(
            (candidate) => candidate.channel === module.id,
          );
          if (link === undefined) return { id: module.id, connected: null };
          return {
            id: module.id,
            connected: describeChannelLink(link),
            pending: await describeSlackPending(ctx.db, {
              ownerId: ctx.session.user.id,
              link,
              now,
            }),
          };
        }),
      ),
    };
  });
