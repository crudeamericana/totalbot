import { addCustomMcpInput, addCustomMcpOutput } from "./add-custom-mcp.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { ConflictError } from "~/server/errors";

/** Adds the caller's own remote MCP server; with sign-in, returns where to finish it. */
export const addCustomMcp = protectedProcedure
  .input(addCustomMcpInput)
  .output(addCustomMcpOutput)
  .mutation(() => {
    throw new ConflictError(
      "Custom app installation is disabled until its permission and approval policy is enforced.",
    );
  });
