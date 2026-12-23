import { removeTriggerInput, removeTriggerOutput } from "./remove.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { removeTrigger } from "~/server/triggers/remove-trigger";

/** Deletes a trigger in Composio, then the row and its runs; refused while it is running. */
export const remove = protectedProcedure
  .input(removeTriggerInput)
  .output(removeTriggerOutput)
  .mutation(({ ctx, input }) =>
    removeTrigger(ctx.db, {
      subscriptionId: input.id,
      ownerId: ctx.session.user.id,
      now: new Date(),
    }),
  );
