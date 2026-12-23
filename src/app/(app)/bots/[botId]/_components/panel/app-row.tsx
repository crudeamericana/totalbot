"use client";

import { appStatus } from "~/app/(app)/bots/[botId]/_utils/app-status";
import { AccountRow } from "~/app/_components/connections/account-row";
import { AppLogo } from "~/app/_components/connections/app-logo";
import { useConnect } from "~/app/_hooks/use-connect";
import {
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "~/design-system/components/accordion";
import { Button } from "~/design-system/components/button";
import { ItemList } from "~/design-system/components/item-list";
import { IconPlus } from "~/design-system/icons";
import { cx } from "~/design-system/lib/cx";
import type { RouterInputs, RouterOutputs } from "~/trpc/react";

type ConnectedApp =
  RouterOutputs["connections"]["listAccounts"]["apps"][number];
type ConnectedAccount = ConnectedApp["accounts"][number];

/**
 * One of your apps in the Apps tab: its logo, name and status, opening to its accounts and Add
 * account, which send the person to Composio and back to `returnTo`. Its trigger carries
 * `data-app-trigger`, so the tab's Remove dialog can hand focus back to it.
 */
export function AppRow({
  app,
  returnTo,
  onRemoveAccount,
}: {
  app: ConnectedApp;
  returnTo: RouterInputs["connections"]["connect"]["returnTo"];
  /** Opens the tab's Remove dialog, which outlives this row when it removes the last account. */
  onRemoveAccount: (account: ConnectedAccount) => void;
}) {
  const { connect, leaving } = useConnect();
  const status = appStatus(app.accounts);

  return (
    <AccordionItem value={app.slug} className="border-b-0">
      <AccordionTrigger data-app-trigger={app.slug}>
        <AppLogo name={app.name} logoUrl={app.logoUrl} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{app.name}</span>
          <span
            className={cx(
              "truncate text-caption",
              status.critical ? "text-critical-ink" : "text-ink-secondary",
            )}
          >
            {status.text}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionPanel className="flex flex-col items-start gap-2">
        <ItemList
          variant="plain"
          columns={1}
          aria-label={`${app.name} accounts`}
          className="w-full"
        >
          {app.accounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              toolkit={app.slug}
              returnTo={returnTo}
              onRemove={() => onRemoveAccount(account)}
            />
          ))}
        </ItemList>
        {app.noAuth ? null : (
          <Button
            iconStart={<IconPlus />}
            loading={leaving}
            onClick={() => connect({ toolkit: app.slug, returnTo })}
          >
            Add account
          </Button>
        )}
      </AccordionPanel>
    </AccordionItem>
  );
}
