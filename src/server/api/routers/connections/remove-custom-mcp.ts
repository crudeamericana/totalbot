import {
  removeCustomMcpInput,
  removeCustomMcpOutput,
} from "./remove-custom-mcp.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { removeCustomMcpServer } from "~/server/composio/custom-mcp-servers";

/** Removes one of the caller's own MCP servers and its accounts. */
export const removeCustomMcp = protectedProcedure
  .input(removeCustomMcpInput)
  .output(removeCustomMcpOutput)
  .mutation(async ({ ctx, input }) => {
    await removeCustomMcpServer(ctx.db, ctx.session.user.id, input.slug);
    return { ok: true } as const;
  });
