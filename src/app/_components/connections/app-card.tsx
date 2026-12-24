"use client";

import { useRef, useState } from "react";

import { AccountRow } from "~/app/_components/connections/account-row";
import { AppLogo } from "~/app/_components/connections/app-logo";
import { RemoveAccountDialog } from "~/app/_components/connections/remove-account-dialog";
import { ServerMenu } from "~/app/_components/connections/server-menu";
import { useConnect } from "~/app/_hooks/use-connect";
import { Badge } from "~/design-system/components/badge";
import { IconButton } from "~/design-system/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "~/design-system/components/card";
import { ItemList } from "~/design-system/components/item-list";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconPlus } from "~/design-system/icons";
import type { RouterInputs, RouterOutputs } from "~/trpc/react";

type ConnectedApp =
  RouterOutputs["connections"]["listAccounts"]["apps"][number];
type ConnectedAccount = ConnectedApp["accounts"][number];
/** An app on a card: one you connected, or a catalog toolkit with no accounts yet. */
export type CardApp = ConnectedApp;

/**
 * One app: its logo and name with a + in the corner (Connect, or Add account once it has one), then its accounts;
 * which send the person to Composio and back to `returnTo`. An app with no sign-in reads Ready there.
 * A custom server's card is marked Custom and has a menu to remove the server.
 */
export function AppCard({
  app,
  returnTo,
  onRemoveServer,
}: {
  app: CardApp;
  returnTo: RouterInputs["connections"]["connect"]["returnTo"];
  /** Opens the Remove server dialog, which outlives this card. */
  onRemoveServer: () => void;
}) {
  const { connect, leaving } = useConnect();
  const hasAccounts = app.accounts.length > 0;
  // The dialog lives here, not in the row it removes, so it can close and hand focus to the
  // card's button. The account stays set while the dialog animates out.
  const [removing, setRemoving] = useState<ConnectedAccount | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const cardButton = useRef<HTMLButtonElement>(null);
  const connectLabel = hasAccounts
    ? `Add a ${app.name} account`
    : `Connect ${app.name}`;
  // An app with no sign-in has nothing to connect, so its corner says it is ready instead.
  const supported = app.slug === "gmail" || app.slug === "googlecalendar";
  const connectButton = !supported ? (
    <span className="text-label text-ink-secondary">Not supported yet</span>
  ) : app.noAuth ? (
    <span className="text-label text-ink-secondary">Ready</span>
  ) : (
    <Tooltip content={hasAccounts ? "Add account" : "Connect"}>
      <IconButton
        ref={cardButton}
        aria-label={connectLabel}
        loading={leaving}
        onClick={() => connect({ toolkit: app.slug, returnTo })}
      >
        <IconPlus />
      </IconButton>
    </Tooltip>
  );

  return (
    <Card className="h-full">
      <CardHeader
        // The + lines up with the logo and name, not the top edge.
        className="items-center"
        action={
          app.custom ? (
            <>
              <Badge tone="subtle">Custom</Badge>
              {connectButton}
              <ServerMenu onRemove={onRemoveServer} />
            </>
          ) : (
            connectButton
          )
        }
      >
        <div className="flex min-w-0 items-center gap-3">
          <AppLogo name={app.name} logoUrl={app.logoUrl} />
          <CardTitle className="min-w-0 truncate">{app.name}</CardTitle>
        </div>
      </CardHeader>
      {/* Only accounts need a body; a tile without them stays as short as its header. */}
      {hasAccounts ? (
        <CardContent className="px-3 pb-3">
          {/* The accounts sit in their own inset panel, apart from the app they belong to. */}
          <ItemList
            variant="plain"
            columns={1}
            aria-label={`${app.name} accounts`}
            className="w-full rounded-inner border border-line bg-sunken px-2 py-1"
          >
            {app.accounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                toolkit={app.slug}
                returnTo={returnTo}
                onRemove={() => {
                  setRemoving(account);
                  setRemoveOpen(true);
                }}
              />
            ))}
          </ItemList>
        </CardContent>
      ) : null}
      {removing === null ? null : (
        <RemoveAccountDialog
          account={removing}
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          finalFocus={cardButton}
        />
      )}
    </Card>
  );
}
