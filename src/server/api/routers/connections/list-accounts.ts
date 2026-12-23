import { listAccountsOutput } from "./list-accounts.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { listConnectedApps } from "~/server/composio/list-connected-apps";

/** The caller's connected accounts grouped by app, plus each of their own MCP servers. */
export const listAccounts = protectedProcedure
  .output(listAccountsOutput)
  .query(({ ctx }) =>
    listConnectedApps(ctx.db, ctx.session.user.id, new Date()),
  );
