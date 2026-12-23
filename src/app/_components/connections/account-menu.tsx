"use client";

import { IconButton } from "~/design-system/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/design-system/components/dropdown-menu";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconDots, IconPen, IconTrash } from "~/design-system/icons";

/** An account's menu: Rename, then Remove after a separator, since it destroys something. */
export function AccountMenu({
  autoFocus,
  onRename,
  onRemove,
}: {
  /** Focuses the menu button as it appears, as when a rename ends. */
  autoFocus: boolean;
  onRename: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <Tooltip content="Account options">
        <DropdownMenuTrigger
          render={
            <IconButton aria-label="Account options" autoFocus={autoFocus}>
              <IconDots />
            </IconButton>
          }
        />
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem icon={<IconPen />} onClick={onRename}>
          Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          icon={<IconTrash />}
          tone="critical"
          onClick={onRemove}
        >
          Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
