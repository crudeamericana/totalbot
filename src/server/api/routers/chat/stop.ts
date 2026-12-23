import { stopChatInput } from "./stop.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { stopWebTurn } from "~/server/channels/web-chat";
import { redis } from "~/server/clients/redis";

/** Stop for web chat: the running turn sees the request within about a second and aborts. */
export const stop = protectedProcedure
  .input(stopChatInput)
  .mutation(({ ctx, input }) =>
    stopWebTurn(
      { ownerId: ctx.session.user.id, threadId: input.threadId },
      { db: ctx.db, store: redis },
    ),
  );
