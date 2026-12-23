import "server-only";
import type { RenameInput } from "~/server/api/routers/connections/rename.schema";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import {
  AccountNotFoundError,
  AliasTakenError,
} from "~/server/composio/errors";
import { ownedAccounts } from "~/server/composio/owned-accounts";
import { lookupAppName } from "~/server/composio/toolkit-lookup";

const sameAlias = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Deletes one of the owner's accounts; an id that is not theirs changes nothing. */
export const disconnectAccount = async (
  ownerId: string,
  accountId: string,
): Promise<void> => {
  const account = (await ownedAccounts(ownerId)).find(
    (owned) => owned.id === accountId,
  );
  if (!account) throw new AccountNotFoundError();
  await composioCall("connectedAccounts.delete", () =>
    composioClient().connectedAccounts.delete(account.id),
  );
};

/** Sets or clears (empty) an account's alias, unique per app among the owner's accounts. */
export const renameAccount = async (
  ownerId: string,
  input: RenameInput,
): Promise<void> => {
  const accounts = await ownedAccounts(ownerId);
  const account = accounts.find((owned) => owned.id === input.accountId);
  if (!account) throw new AccountNotFoundError();

  const taken = accounts.some(
    (other) =>
      other.id !== account.id &&
      other.toolkit.slug === account.toolkit.slug &&
      other.alias &&
      sameAlias(other.alias, input.alias),
  );
  if (input.alias && taken) {
    throw new AliasTakenError(
      await lookupAppName(account.toolkit.slug),
      input.alias,
    );
  }
  await composioCall("connectedAccounts.update", () =>
    composioClient().connectedAccounts.update(account.id, {
      alias: input.alias,
    }),
  );
};
