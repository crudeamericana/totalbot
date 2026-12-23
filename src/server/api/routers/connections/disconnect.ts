import { disconnectInput, disconnectOutput } from "./disconnect.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { disconnectAccount } from "~/server/composio/manage-account";

/** Removes one of the caller's connected accounts. */
export const disconnect = protectedProcedure
  .input(disconnectInput)
  .output(disconnectOutput)
  .mutation(async ({ ctx, input }) => {
    await disconnectAccount(ctx.session.user.id, input.accountId);
    return { ok: true } as const;
  });
