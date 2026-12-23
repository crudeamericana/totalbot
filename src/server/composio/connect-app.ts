import "server-only";
import { z } from "zod";
import type { ConnectInput } from "~/server/api/routers/connections/connect.schema";
import type { FinishConnectInput } from "~/server/api/routers/connections/finish-connect.schema";
import { env } from "~/env";
import type { PrismaClient } from "~/generated/prisma/client";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import type { ComposioAccount } from "~/server/composio/describe-accounts";
import {
  AccountNotFoundError,
  AppNeedsNoSignInError,
  ComposioUnavailableError,
  TooManyAccountsError,
} from "~/server/composio/errors";
import {
  abandonedConnectAfterMs,
  isAbandonedConnect,
} from "~/server/composio/is-abandoned-connect";
import { ownedAccounts } from "~/server/composio/owned-accounts";
import {
  composioSessionConfig,
  maxAccountsPerApp,
} from "~/server/composio/session-config";
import { lookupAppName } from "~/server/composio/toolkit-lookup";
import { composioUserId } from "~/server/identity";

const isConnecting = (account: ComposioAccount) =>
  account.status === "INITIATED" || account.status === "INITIALIZING";

const isBroken = (account: ComposioAccount) =>
  !isConnecting(account) && account.status !== "ACTIVE";

// Composio's 400 for an app with nothing to sign in to; its bots can use it without an account.
const noAuthRefusal = z.object({
  status: z.literal(400),
  error: z.object({
    error: z.union([
      z.object({ code: z.literal(4326) }),
      z.object({ slug: z.literal("ToolRouterV2_ToolkitsIsNoAuth") }),
    ]),
  }),
});

const callbackUrl = (input: ConnectInput) => {
  const url = new URL(input.returnTo, env.BETTER_AUTH_URL);
  url.searchParams.set("connected", input.toolkit);
  if (input.replaceAccountId) {
    url.searchParams.set("replace", input.replaceAccountId);
  }
  return url.toString();
};

/** Starts Composio's connect page for an app; returns where to send the person. */
export const connectApp = async (
  db: PrismaClient,
  ownerId: string,
  input: ConnectInput,
  now: Date,
): Promise<{ redirectUrl: string }> => {
  // A custom toolkit is private to the owner who added it, so another's slug is refused like a missing account.
  if (/^custom_/i.test(input.toolkit)) {
    const server = await db.customMcpServer.findFirst({
      where: {
        ownerId,
        toolkitSlug: { equals: input.toolkit, mode: "insensitive" },
      },
    });
    if (!server) throw new AccountNotFoundError();
  }
  const ofApp = (await ownedAccounts(ownerId)).filter(
    (account) => account.toolkit.slug === input.toolkit,
  );
  if (
    input.replaceAccountId &&
    !ofApp.some(
      (account) => account.id === input.replaceAccountId && isBroken(account),
    )
  ) {
    throw new AccountNotFoundError();
  }

  const abandoned = ofApp.filter((account) => isAbandonedConnect(account, now));
  for (const account of abandoned) {
    await composioCall("connectedAccounts.delete", () =>
      composioClient().connectedAccounts.delete(account.id),
    );
  }

  const counted = ofApp.filter(
    (account) => !isConnecting(account) && !abandoned.includes(account),
  );
  if (!input.replaceAccountId && counted.length >= maxAccountsPerApp) {
    throw new TooManyAccountsError(await lookupAppName(input.toolkit));
  }

  const session = await composioCall("create", () =>
    composioClient().create(composioUserId(ownerId), composioSessionConfig()),
  );
  const request = await composioCall("session.authorize", () =>
    session
      .authorize(input.toolkit, { callbackUrl: callbackUrl(input) })
      .catch(async (error) => {
        if (!noAuthRefusal.safeParse(error).success) throw error;
        throw new AppNeedsNoSignInError(await lookupAppName(input.toolkit));
      }),
  );
  if (!request.redirectUrl) throw new ComposioUnavailableError();
  return { redirectUrl: request.redirectUrl };
};

/** Replaces a broken account after Reconnect; any input that does not check out changes nothing. */
export const finishReconnect = async (
  ownerId: string,
  input: FinishConnectInput,
  now: Date,
): Promise<void> => {
  const { newAccountId, replaceAccountId } = input;
  if (input.status !== "success" || !newAccountId || !replaceAccountId) return;
  if (newAccountId === replaceAccountId) return;

  const accounts = await ownedAccounts(ownerId);
  const previous = accounts.find((account) => account.id === replaceAccountId);
  const replacement = accounts.find((account) => account.id === newAccountId);
  if (
    !previous ||
    !replacement ||
    !isBroken(previous) ||
    replacement.status !== "ACTIVE" ||
    replacement.toolkit.slug !== previous.toolkit.slug
  ) {
    return;
  }
  // Only an account made by this Reconnect counts, never one that already existed.
  const createdAt = Date.parse(replacement.createdAt);
  const isNewer = createdAt > Date.parse(previous.createdAt);
  const isFresh = now.getTime() - createdAt <= abandonedConnectAfterMs;
  // Written so an unreadable date (NaN) fails both checks and changes nothing.
  if (!(isNewer && isFresh)) return;

  // Aliases are unique per user and app, so the old account goes first.
  await composioCall("connectedAccounts.delete", () =>
    composioClient().connectedAccounts.delete(previous.id),
  );
  if (previous.alias) {
    const alias = previous.alias;
    await composioCall("connectedAccounts.update", () =>
      composioClient().connectedAccounts.update(replacement.id, { alias }),
    );
  }
};
