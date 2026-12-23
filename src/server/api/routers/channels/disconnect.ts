import { disconnectInput, disconnectOutput } from "./disconnect.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { disconnectChannel } from "~/server/channels/disconnect-channel";

/** Disconnects the caller from a channel, service side first; it works for a channel this app no longer keeps too. */
export const disconnect = protectedProcedure
  .input(disconnectInput)
  .output(disconnectOutput)
  .mutation(async ({ ctx, input }) => {
    const removed = await disconnectChannel(ctx.db, {
      ownerId: ctx.session.user.id,
      channel: input.channel,
    });
    return { removed };
  });
