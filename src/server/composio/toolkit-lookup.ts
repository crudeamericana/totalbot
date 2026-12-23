import "server-only";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import { titleCaseSlug } from "~/server/composio/describe-accounts";

/** Composio's toolkits for these slugs, by slug; a slug Composio does not know is absent. */
export const lookupToolkits = async (slugs: string[]) => {
  const toolkits = await composioCall("toolkits.retrieveMulti", () =>
    composioClient()
      .getClient()
      .toolkits.retrieveMulti({ toolkits: slugs, limit: slugs.length }),
  );
  return new Map(toolkits.items.map((toolkit) => [toolkit.slug, toolkit]));
};

/** The app's display name, falling back to its slug in title case. */
export const lookupAppName = async (slug: string) =>
  (await lookupToolkits([slug])).get(slug)?.name ?? titleCaseSlug(slug);
