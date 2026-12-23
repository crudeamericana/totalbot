import type { RouterInputs, RouterOutputs } from "~/trpc/react";

type ListToolkitsPage = RouterOutputs["connections"]["listToolkits"];

/** The `listToolkits` input for a search, the same object on the server and the client so their query keys match. */
export const toolkitsInput = (
  search: string,
): Omit<RouterInputs["connections"]["listToolkits"], "cursor"> =>
  search === "" ? {} : { search };

/** Pages follow Composio's cursor; a short or empty page can still have one. */
export const toolkitPages = {
  getNextPageParam: (page: ListToolkitsPage) => page.nextCursor,
};
