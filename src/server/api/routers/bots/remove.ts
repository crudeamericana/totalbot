import { removeBotInput, removeBotOutput } from "./remove.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { removeBot } from "~/server/bots/remove-bot";

/** Deletes one of the caller's bots with its chat, routines, triggers and memory; refused while it is working. */
export const remove = protectedProcedure
  .input(removeBotInput)
  .output(removeBotOutput)
  .mutation(({ ctx, input }) =>
    removeBot(ctx.db, {
      botId: input.botId,
      ownerId: ctx.session.user.id,
      now: new Date(),
    }),
  );
