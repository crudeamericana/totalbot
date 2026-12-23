import "server-only";
import { titleCaseSlug } from "~/server/composio/describe-accounts";

/** Composio's display name when it differs from the slug, else the slug in title case. */
export const toolkitAppName = (toolkit: { slug: string; name?: string }) => {
  const name = toolkit.name?.trim();
  return name && name.toLowerCase() !== toolkit.slug.toLowerCase()
    ? name
    : titleCaseSlug(toolkit.slug);
};
