import "server-only";
import type { ListAccountsOutput } from "~/server/api/routers/connections/list-accounts.schema";
import type { PrismaClient } from "~/generated/prisma/client";
import {
  describeAccounts,
  titleCaseSlug,
} from "~/server/composio/describe-accounts";
import { logoUrl } from "~/server/composio/logo-url";
import { ownedAccounts } from "~/server/composio/owned-accounts";
import { lookupToolkits } from "~/server/composio/toolkit-lookup";

/**
 * The owner's accounts grouped by app, plus every MCP server of theirs (accounts or not), with logos from one
 * Composio toolkit lookup. Our rows say which apps are the owner's servers and name them: Composio's `type`
 * would also mark custom toolkits that are not the owner's.
 */
export const listConnectedApps = async (
  db: PrismaClient,
  ownerId: string,
  now: Date,
): Promise<ListAccountsOutput> => {
  const [accounts, servers] = await Promise.all([
    ownedAccounts(ownerId),
    db.customMcpServer.findMany({
      where: { ownerId },
      select: { toolkitSlug: true, name: true, authScheme: true },
    }),
  ]);
  const serverNames = new Map(
    servers.map((server) => [server.toolkitSlug, server.name]),
  );
  // Other apps came from accounts, so they have a sign-in.
  const noAuthSlugs = new Set(
    servers
      .filter((server) => server.authScheme === "NO_AUTH")
      .map((server) => server.toolkitSlug),
  );
  const slugs = [
    ...new Set([
      ...accounts.map((account) => account.toolkit.slug),
      ...serverNames.keys(),
    ]),
  ];
  if (slugs.length === 0) return { apps: [] };

  const bySlug = await lookupToolkits(slugs);
  const appNames = new Map(
    slugs.map((slug) => [
      slug,
      serverNames.get(slug) ?? bySlug.get(slug)?.name ?? titleCaseSlug(slug),
    ]),
  );

  const described = describeAccounts(accounts, now, appNames);
  const apps = slugs
    .map((slug) => ({
      slug,
      name: appNames.get(slug) ?? titleCaseSlug(slug),
      logoUrl: logoUrl(bySlug.get(slug)?.meta.logo),
      custom: serverNames.has(slug),
      noAuth: noAuthSlugs.has(slug),
      accounts: described
        .filter((account) => account.toolkit === slug)
        .map(({ toolkit: _toolkit, ...account }) => account),
    }))
    .filter((app) => app.custom || app.accounts.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { apps };
};
