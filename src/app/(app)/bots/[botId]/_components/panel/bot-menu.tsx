"use client";

import { useState } from "react";

import { DeleteBotDialog } from "~/app/(app)/bots/[botId]/_components/panel/delete-bot-dialog";
import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { IconButton } from "~/design-system/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/design-system/components/dropdown-menu";
import { Tooltip } from "~/design-system/components/tooltip";
import { cx } from "~/design-system/lib/cx";
import { IconDots, IconTrash } from "~/design-system/icons";

/** The bot's options at the top of its panel, across from Close: deleting it. */
export function BotMenu({
  bot,
  className,
}: {
  bot: ChatBot;
  className?: string;
}) {
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <DropdownMenu>
        <Tooltip content="Bot options">
          <DropdownMenuTrigger
            render={
              <IconButton
                aria-label="Bot options"
                className={cx("rounded-full", className)}
              >
                <IconDots />
              </IconButton>
            }
          />
        </Tooltip>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            icon={<IconTrash />}
            tone="critical"
            onClick={() => setDeleting(true)}
          >
            Delete bot
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteBotDialog bot={bot} open={deleting} onOpenChange={setDeleting} />
    </>
  );
}
