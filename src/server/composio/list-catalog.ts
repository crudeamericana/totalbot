import "server-only";
import type {
  ListToolkitsInput,
  ListToolkitsOutput,
} from "~/server/api/routers/connections/list-toolkits.schema";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import { logoUrl } from "~/server/composio/logo-url";

const pageSize = 48;
const hiddenSlugs = new Set(["slackbot", "composio"]);

/** One page of apps the person can connect: Composio-managed or no-auth, never credential-needing. */
export const listCatalog = async (
  input: ListToolkitsInput,
): Promise<ListToolkitsOutput> => {
  const page = await composioCall("toolkits.list", () =>
    composioClient()
      .getClient()
      .toolkits.list({
        search: input.search || undefined,
        cursor: input.cursor,
        limit: pageSize,
        sort_by: "usage",
        type: "native",
      }),
  );
  const items = page.items
    .filter(
      (toolkit) =>
        !hiddenSlugs.has(toolkit.slug) &&
        (toolkit.no_auth ||
          (toolkit.composio_managed_auth_schemes?.length ?? 0) > 0),
    )
    .map((toolkit) => ({
      slug: toolkit.slug,
      name: toolkit.name,
      logoUrl: logoUrl(toolkit.meta.logo),
      category: toolkit.meta.categories[0]?.name,
      noAuth: toolkit.no_auth ?? false,
    }));
  return { items, nextCursor: page.next_cursor ?? undefined };
};
