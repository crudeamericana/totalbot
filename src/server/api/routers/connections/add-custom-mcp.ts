import { addCustomMcpInput, addCustomMcpOutput } from "./add-custom-mcp.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { addCustomMcpServer } from "~/server/composio/custom-mcp-servers";

/** Adds the caller's own remote MCP server; with sign-in, returns where to finish it. */
export const addCustomMcp = protectedProcedure
  .input(addCustomMcpInput)
  .output(addCustomMcpOutput)
  .mutation(({ ctx, input }) =>
    addCustomMcpServer(ctx.db, ctx.session.user.id, input),
  );
