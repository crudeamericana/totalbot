import { connectInput, connectOutput } from "./connect.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { connectApp } from "~/server/composio/connect-app";

/** Opens Composio's connect page for an app, within the 5-account limit. */
export const connect = protectedProcedure
  .input(connectInput)
  .output(connectOutput)
  .mutation(({ ctx, input }) =>
    connectApp(ctx.db, ctx.session.user.id, input, new Date()),
  );
