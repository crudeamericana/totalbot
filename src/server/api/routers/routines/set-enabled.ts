import {
  setRoutineEnabledInput,
  setRoutineEnabledOutput,
} from "./set-enabled.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { NotFoundError } from "~/server/errors";
import { toRoutineRow } from "~/server/routines/_utils/to-routine-row";
import { nextOccurrence } from "~/server/routines/schedule";

/** Switches a routine on or off. Switching on schedules the next occurrence, so a week off never replays. */
export const setEnabled = protectedProcedure
  .input(setRoutineEnabledInput)
  .output(setRoutineEnabledOutput)
  .mutation(async ({ ctx, input }) => {
    const routine = await ctx.db.routine.findFirst({
      where: { id: input.id, bot: { ownerId: ctx.session.user.id } },
    });
    if (!routine) throw new NotFoundError("routine");
    // Re-switching to the same state must not move a due, unclaimed nextRunAt.
    const unchanged = input.enabled
      ? routine.enabled && routine.nextRunAt !== null
      : !routine.enabled;
    if (unchanged) return toRoutineRow(routine);
    const updated = await ctx.db.routine.update({
      where: { id: routine.id },
      data: {
        enabled: input.enabled,
        nextRunAt: input.enabled
          ? nextOccurrence({
              cron: routine.cron,
              timezone: routine.timezone,
              after: new Date(),
            })
          : null,
      },
    });
    return toRoutineRow(updated);
  });
