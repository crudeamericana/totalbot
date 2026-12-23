"use client";

import { IconButton } from "~/design-system/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/design-system/components/dropdown-menu";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconDots, IconTrash } from "~/design-system/icons";

/** A custom MCP server's menu on its card, beside the menus of its accounts. */
export function ServerMenu({ onRemove }: { onRemove: () => void }) {
  return (
    <DropdownMenu>
      <Tooltip content="Server options">
        <DropdownMenuTrigger
          render={
            <IconButton aria-label="Server options">
              <IconDots />
            </IconButton>
          }
        />
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          icon={<IconTrash />}
          tone="critical"
          onClick={onRemove}
        >
          Remove server
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
