import { createBotOutput } from "./create.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { botViewSelect } from "~/server/bots/bot-view-select";
import { writeFirstMessage } from "~/server/bots/first-message";
import { isMainBotViolation } from "~/server/bots/_utils/is-main-bot-violation";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";

/** A repeated or racing start returns the same assistant; it never creates a specialist. */
export const start = protectedProcedure
  .output(createBotOutput)
  .mutation(async ({ ctx }) => {
    const ownerId = ctx.session.user.id;
    const existing = () =>
      ctx.db.bot.findFirst({
        where: { ownerId, isMain: true },
        select: botViewSelect,
      });
    const current = await existing();
    if (current) return current;

    try {
      const bot = await ctx.db.bot.create({
        data: {
          ownerId,
          isMain: true,
          name: "ZipBot",
          nameKey: "zipbot",
          palette: "teal",
          shape: "rocket",
        },
        select: botViewSelect,
      });
      // Same no-model, no-provider first greeting as the existing creation path.
      await writeFirstMessage(ctx.db, {
        botId: bot.id,
        botName: bot.name,
        ownerName: ctx.session.user.name,
      });
      return bot;
    } catch (error) {
      if (
        error instanceof Error &&
        (isMainBotViolation(error) || isNameKeyViolation(error))
      ) {
        const winner = await existing();
        if (winner) return winner;
      }
      throw error;
    }
  });
