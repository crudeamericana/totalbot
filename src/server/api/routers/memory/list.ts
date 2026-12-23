import { listMemoryInput, listMemoryOutput } from "./list.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { NotFoundError } from "~/server/errors";
import { listBotMemoryFiles } from "~/server/memory/_utils/list-bot-memory-files";

/** A bot's memory files and its owner's, for the Memory panel. */
export const list = protectedProcedure
  .input(listMemoryInput)
  .output(listMemoryOutput)
  .query(async ({ ctx, input }) => {
    const bot = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId: ctx.session.user.id },
      select: { id: true, ownerId: true },
    });
    if (!bot) throw new NotFoundError("bot");
    return listBotMemoryFiles(ctx.db, bot);
  });
