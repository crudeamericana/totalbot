import { renameInput, renameOutput } from "./rename.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { renameAccount } from "~/server/composio/manage-account";

/** Names one of the caller's accounts, or clears the name. */
export const rename = protectedProcedure
  .input(renameInput)
  .output(renameOutput)
  .mutation(async ({ ctx, input }) => {
    await renameAccount(ctx.session.user.id, input);
    return { ok: true } as const;
  });
