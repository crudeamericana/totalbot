import {
  finishConnectInput,
  finishConnectOutput,
} from "./finish-connect.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { finishReconnect } from "~/server/composio/connect-app";

/** Completes a Reconnect: the new account takes the old one's alias and the old one is deleted. */
export const finishConnect = protectedProcedure
  .input(finishConnectInput)
  .output(finishConnectOutput)
  .mutation(async ({ ctx, input }) => {
    await finishReconnect(ctx.session.user.id, input, new Date());
    return { ok: true } as const;
  });
