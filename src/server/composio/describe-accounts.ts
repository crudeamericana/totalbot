import "server-only";
import type { ConnectedAccountListResponse } from "@composio/core";
import { z } from "zod";
import { isAbandonedConnect } from "~/server/composio/is-abandoned-connect";
import type {
  AccountStatus,
  ConnectedAccount,
} from "~/server/api/routers/connections/list-accounts.schema";

export type ComposioAccount = ConnectedAccountListResponse["items"][number];

/** The fields `describeAccounts` reads, so a caller needs no full Composio account. */
export type DescribableAccount = Pick<
  ComposioAccount,
  "id" | "alias" | "status" | "statusReason" | "toolkit" | "createdAt"
> & { state?: object };

const statusByComposioStatus = {
  ACTIVE: "active",
  EXPIRED: "broken",
  FAILED: "broken",
  INACTIVE: "broken",
  REVOKED: "broken",
  INITIATED: "connecting",
  INITIALIZING: "connecting",
} as const satisfies Record<ComposioAccount["status"], AccountStatus>;

const displayNameState = z.object({
  state: z.object({ val: z.object({ displayName: z.string().min(1) }) }),
});

export const titleCaseSlug = (slug: string) =>
  slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** An account of a toolkit, labelled and with a status; abandoned connects (see `isAbandonedConnect`) are dropped. */
export type DescribedAccount = ConnectedAccount & { toolkit: string };

/** Position labels count by creation date among an app's accounts that are not abandoned, so a rename never shifts them. */
export const describeAccounts = (
  items: DescribableAccount[],
  now: Date,
  appNames: ReadonlyMap<string, string> = new Map(),
): DescribedAccount[] => {
  const oldestFirst = items
    .filter((account) => !isAbandonedConnect(account, now))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const positions = new Map<string, number>();
  const described: DescribedAccount[] = [];
  for (const account of oldestFirst) {
    const toolkit = account.toolkit.slug;
    const position = (positions.get(toolkit) ?? 0) + 1;
    positions.set(toolkit, position);
    const status = statusByComposioStatus[account.status];
    const alias = account.alias || undefined;
    const displayName = displayNameState.safeParse(account);
    const appName = appNames.get(toolkit) ?? titleCaseSlug(toolkit);
    described.push({
      id: account.id,
      toolkit,
      alias,
      status,
      label:
        alias ??
        (displayName.success
          ? displayName.data.state.val.displayName
          : `${appName} ${position}`),
    });
  }
  return described;
};
