import { listTriggersInput, listTriggersOutput } from "./list.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { NotFoundError } from "~/server/errors";
import { toTriggerRow } from "~/server/triggers/_utils/to-trigger-row";

/** The bot's triggers, oldest first. */
export const list = protectedProcedure
  .input(listTriggersInput)
  .output(listTriggersOutput)
  .query(async ({ ctx, input }) => {
    const bot = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId: ctx.session.user.id },
      select: { id: true },
    });
    if (!bot) throw new NotFoundError("bot");
    const subscriptions = await ctx.db.triggerSubscription.findMany({
      where: { botId: bot.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return subscriptions.map(toTriggerRow);
  });
