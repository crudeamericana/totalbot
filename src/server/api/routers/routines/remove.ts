import { removeRoutineInput, removeRoutineOutput } from "./remove.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { removeRoutine } from "~/server/routines/remove-routine";

/** Deletes a routine and its runs; refused while it is running. */
export const remove = protectedProcedure
  .input(removeRoutineInput)
  .output(removeRoutineOutput)
  .mutation(({ ctx, input }) =>
    removeRoutine(ctx.db, {
      routineId: input.id,
      ownerId: ctx.session.user.id,
      now: new Date(),
    }),
  );
