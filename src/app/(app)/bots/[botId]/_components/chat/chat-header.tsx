"use client";

import { sidePanelId } from "~/app/(app)/bots/[botId]/_components/panel/side-panel";
import { usePanelOpen } from "~/app/(app)/_hooks/use-panel-open";
import { botMoods } from "~/app/(app)/_utils/bot-moods";
import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { Button } from "~/design-system/components/button";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconChevronRight, IconStarSolid } from "~/design-system/icons";

/** The chat's top bar: who you are talking to, as one pill with its face and name that opens the side panel. */
export function ChatHeader({
  bot,
  replying,
}: {
  bot: ChatBot;
  replying: boolean;
}) {
  const [panelOpen, setPanelOpen] = usePanelOpen();
  return (
    <header className="relative flex h-16 shrink-0 items-center justify-center px-4 sm:px-6">
      <h1 className="flex min-w-0 items-center gap-2">
        <Tooltip content={panelOpen ? "Hide panel" : "Show panel"}>
          <Button
            size="lg"
            className="group max-w-full gap-2 rounded-full border border-line bg-surface pr-3.5 pl-1.5 aria-expanded:bg-wash"
            aria-expanded={panelOpen}
            aria-controls={sidePanelId}
            onClick={() => {
              // The bot looks up, happy to see you, as its panel opens.
              if (!panelOpen) botMoods.greet(bot.id);
              setPanelOpen(!panelOpen);
            }}
          >
            {/* Static: the pill's bot holds still, so the bots in the sidebars and the chat carry the motion. */}
            <BotAvatar
              palette={bot.palette}
              shape={bot.shape}
              size={28}
              state="static"
            />
            <span className="truncate">{bot.name}</span>
            {/* Shown on hover and focus, pointing the way the panel opens; it turns back once the panel is open. */}
            <span
              aria-hidden
              className="-ml-2 flex w-0 justify-center overflow-hidden text-ink-tertiary opacity-0 transition-[margin,width,opacity,rotate] duration-150 ease-snap group-hover:-ml-1 group-hover:w-4 group-hover:opacity-100 group-focus-visible:-ml-1 group-focus-visible:w-4 group-focus-visible:opacity-100 group-aria-expanded:rotate-180 [&_svg]:size-4"
            >
              <IconChevronRight />
            </span>
          </Button>
        </Tooltip>
        {bot.isMain ? (
          <Tooltip content="Your main bot answers in your channels">
            <span className="text-caution [&_svg]:size-4">
              <IconStarSolid aria-label="Main bot" />
            </span>
          </Tooltip>
        ) : null}
      </h1>
      <p
        aria-hidden
        className="absolute right-4 shrink-0 text-caption text-ink-tertiary transition-opacity duration-150 ease-snap data-[replying=false]:opacity-0 sm:right-6"
        data-replying={replying}
      >
        Replying…
      </p>
    </header>
  );
}
