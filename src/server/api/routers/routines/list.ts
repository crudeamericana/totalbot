import { listRoutinesInput, listRoutinesOutput } from "./list.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { NotFoundError } from "~/server/errors";
import { toRoutineRow } from "~/server/routines/_utils/to-routine-row";

/** The bot's routines, oldest first. */
export const list = protectedProcedure
  .input(listRoutinesInput)
  .output(listRoutinesOutput)
  .query(async ({ ctx, input }) => {
    const bot = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId: ctx.session.user.id },
      select: { id: true },
    });
    if (!bot) throw new NotFoundError("bot");
    const routines = await ctx.db.routine.findMany({
      where: { botId: bot.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return routines.map(toRoutineRow);
  });
