import { createBotInput, createBotOutput } from "./create.schema";
import { BotNameTakenError } from "~/server/agent/errors";
import { protectedProcedure } from "~/server/api/trpc";
import { botViewSelect } from "~/server/bots/bot-view-select";
import { writeFirstMessage } from "~/server/bots/first-message";
import { isMainBotViolation } from "~/server/bots/_utils/is-main-bot-violation";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";
import { toNameKey } from "~/server/bots/_utils/name-key";

/** Creates a bot for the caller with the name and look they chose, ready to chat. Their first bot becomes the main bot. */
export const create = protectedProcedure
  .input(createBotInput)
  .output(createBotOutput)
  .mutation(async ({ ctx, input }) => {
    const ownerId = ctx.session.user.id;
    const createBot = (isMain: boolean) =>
      ctx.db.bot.create({
        data: {
          ownerId,
          isMain,
          name: input.name,
          nameKey: toNameKey(input.name),
          palette: input.palette,
          shape: input.shape,
        },
        select: botViewSelect,
      });
    const isFirstBot = (await ctx.db.bot.count({ where: { ownerId } })) === 0;
    // The new bot speaks first, so its chat opens with it asking how it can help.
    const greeted = async (bot: Awaited<ReturnType<typeof createBot>>) => {
      await writeFirstMessage(ctx.db, {
        botId: bot.id,
        botName: input.name,
        ownerName: ctx.session.user.name,
      });
      return bot;
    };
    try {
      try {
        return await greeted(await createBot(isFirstBot));
      } catch (error) {
        // A concurrent first create committed its main bot after our count; the index keeps that one main.
        if (isFirstBot && error instanceof Error && isMainBotViolation(error))
          return await greeted(await createBot(false));
        throw error;
      }
    } catch (error) {
      if (error instanceof Error && isNameKeyViolation(error))
        throw new BotNameTakenError(input.name);
      throw error;
    }
  });
