"use client";

import { useState } from "react";

import { AccountMenu } from "~/app/_components/connections/account-menu";
import { RenameAccountField } from "~/app/_components/connections/rename-account-field";
import { useConnect } from "~/app/_hooks/use-connect";
import { brokenText, connectingText } from "~/app/_utils/account-status-text";
import { Button } from "~/design-system/components/button";
import { Item, ItemActions } from "~/design-system/components/item-list";
import type { RouterInputs, RouterOutputs } from "~/trpc/react";

type ConnectedAccount =
  RouterOutputs["connections"]["listAccounts"]["apps"][number]["accounts"][number];

const statusLine = {
  active: null,
  broken: <span className="text-critical-ink">{brokenText}</span>,
  connecting: connectingText,
} as const;

/**
 * One connected account in an app's `ItemList`: its label, its state when it is not working, and
 * its actions. Reconnect (broken only) sends the person to Composio and back to `returnTo`.
 */
export function AccountRow({
  account,
  toolkit,
  returnTo,
  onRemove,
}: {
  account: ConnectedAccount;
  toolkit: string;
  returnTo: RouterInputs["connections"]["connect"]["returnTo"];
  /** Opens the card's Remove dialog, which outlives this row. */
  onRemove: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  // After a rename the menu button comes back and takes focus, so the keyboard keeps its place.
  const [focusMenu, setFocusMenu] = useState(false);
  const reconnect = useConnect();
  const endRename = () => {
    setRenaming(false);
    setFocusMenu(true);
  };

  return (
    <Item
      // Tighter than a default row: accounts are a compact list inside their app's card.
      className="min-h-11 py-2"
      title={
        renaming ? (
          <RenameAccountField account={account} onDone={endRename} />
        ) : (
          // A long email cuts off in a narrow card or the side panel instead of pushing the menu out.
          <span className="block truncate" title={account.label}>
            {account.label}
          </span>
        )
      }
      description={renaming ? null : statusLine[account.status]}
    >
      <ItemActions>
        {renaming || account.status === "connecting" ? null : (
          <>
            {account.status === "broken" ? (
              <Button
                loading={reconnect.leaving}
                onClick={() =>
                  reconnect.connect({
                    toolkit,
                    returnTo,
                    replaceAccountId: account.id,
                  })
                }
              >
                Reconnect
              </Button>
            ) : null}
            <AccountMenu
              autoFocus={focusMenu}
              onRename={() => setRenaming(true)}
              onRemove={onRemove}
            />
          </>
        )}
      </ItemActions>
    </Item>
  );
}
