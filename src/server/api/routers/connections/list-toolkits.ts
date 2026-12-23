import { listToolkitsInput, listToolkitsOutput } from "./list-toolkits.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { listCatalog } from "~/server/composio/list-catalog";

/** The apps Composio can connect for the caller, one page at a time. */
export const listToolkits = protectedProcedure
  .input(listToolkitsInput)
  .output(listToolkitsOutput)
  .query(({ input }) => listCatalog(input));
