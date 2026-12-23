import "server-only";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import type { ComposioAccount } from "~/server/composio/describe-accounts";
import { composioUserId } from "~/server/identity";

const hiddenSlugs = new Set(["slackbot"]);
const pageSize = 100;

const listPages = async (
  ownerId: string,
  cursor: string | undefined,
): Promise<ComposioAccount[]> => {
  const page = await composioCall("connectedAccounts.list", () =>
    composioClient().connectedAccounts.list({
      userIds: [composioUserId(ownerId)],
      limit: pageSize,
      cursor,
    }),
  );
  if (!page.nextCursor) return page.items;
  return [...page.items, ...(await listPages(ownerId, page.nextCursor))];
};

/** Every Composio account the owner has, across pages; also how procedures check that an account id is theirs. */
export const ownedAccounts = async (
  ownerId: string,
): Promise<ComposioAccount[]> => {
  const accounts = await listPages(ownerId, undefined);
  return accounts.filter((account) => !hiddenSlugs.has(account.toolkit.slug));
};
