import { markBotReadInput, markBotReadOutput } from "./mark-read.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { markThreadRead } from "~/server/bots/mark-thread-read";

/** Marks everything in one of the caller's bot chats as read, as when a reply lands while it is open. */
export const markRead = protectedProcedure
  .input(markBotReadInput)
  .output(markBotReadOutput)
  .mutation(async ({ ctx, input }) => {
    await markThreadRead(ctx.db, {
      botId: input.botId,
      ownerId: ctx.session.user.id,
    });
    return { ok: true } as const;
  });
