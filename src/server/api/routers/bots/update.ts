import { updateBotInput, updateBotOutput } from "./update.schema";
import { BotNameTakenError } from "~/server/agent/errors";
import { protectedProcedure } from "~/server/api/trpc";
import { botViewSelect } from "~/server/bots/bot-view-select";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";
import { toNameKey } from "~/server/bots/_utils/name-key";
import { NotFoundError } from "~/server/errors";

/** Restyles one of the caller's bots, and renames it when a name is given. */
export const update = protectedProcedure
  .input(updateBotInput)
  .output(updateBotOutput)
  .mutation(async ({ ctx, input }) => {
    const ownerId = ctx.session.user.id;
    const owned = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId },
      select: { id: true },
    });
    if (owned === null) throw new NotFoundError("bot");
    try {
      return await ctx.db.bot.update({
        where: { id: owned.id },
        data: {
          ...(input.name === undefined
            ? {}
            : { name: input.name, nameKey: toNameKey(input.name) }),
          palette: input.palette,
          shape: input.shape,
        },
        select: botViewSelect,
      });
    } catch (error) {
      if (
        input.name !== undefined &&
        error instanceof Error &&
        isNameKeyViolation(error)
      )
        throw new BotNameTakenError(input.name);
      throw error;
    }
  });
