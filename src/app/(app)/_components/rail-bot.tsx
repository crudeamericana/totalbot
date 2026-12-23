"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { z } from "zod";

import { useBotMood } from "~/app/(app)/_hooks/use-bot-mood";
import { usePanelOpen } from "~/app/(app)/_hooks/use-panel-open";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { IconButton } from "~/design-system/components/button";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconStarSolid } from "~/design-system/icons";
import type { listBotsOutput } from "~/server/api/routers/bots/list.schema";

// Long enough for the pointer-follow easing to bring the turn back to rest.
const settleMilliseconds = 1200;

/** One bot in the rail: its avatar, linking to its chat. */
export function RailBot({
  bot,
  selected,
}: {
  bot: z.infer<typeof listBotsOutput>[number];
  /** Its chat is the page open now. */
  selected: boolean;
}) {
  const name = bot.name;
  // Its open chat says what it is doing; away from its chat, the list says whether it is still working.
  const mood = useBotMood(bot.id) ?? (bot.working ? "thinking" : undefined);
  // With the side panel open its bot carries the motion, so the sidebar's bots hold still.
  const [panelOpen] = usePanelOpen();
  const onBotPage = /^\/bots\/(?!new\b)[^/]+/.test(usePathname());
  // Hovering the row wakes it and turns it toward the pointer. On leaving it stays awake a moment
  // longer, so the turn eases back to rest before it holds still, instead of snapping.
  const [hovered, setHovered] = useState(false);
  const [awake, setAwake] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const enter = () => {
    clearTimeout(settle.current);
    setHovered(true);
    setAwake(true);
  };
  const leave = () => {
    setHovered(false);
    settle.current = setTimeout(() => setAwake(false), settleMilliseconds);
  };
  const still = panelOpen && onBotPage && !awake && mood !== "thinking";
  // The chat open now is read as it arrives, so only other bots show the marker.
  const unread = bot.unread && !selected;
  const label = bot.isMain ? `${name}, main bot` : name;
  return (
    <Tooltip content={name} side="right">
      <IconButton
        size="lg"
        aria-label={unread ? `${label}, new messages` : label}
        aria-current={selected ? "page" : undefined}
        // The avatar and star size themselves; the button's own size would crop the avatar.
        className="size-16 rounded-bubble aria-[current=page]:bg-wash-strong [&_svg]:size-auto"
        render={<Link href={`/bots/${bot.id}`} />}
        onPointerEnter={enter}
        onPointerLeave={leave}
      >
        <BotAvatar
          palette={bot.palette}
          shape={bot.shape}
          size={52}
          state={still ? "static" : (mood ?? "idle")}
          working={mood === "thinking"}
          hovered={hovered}
        />
        {/* The corner holds the unread dot, or else the main bot's star; the ring cuts it off the avatar. */}
        <span
          aria-hidden
          data-unread={unread}
          className="absolute top-0.5 right-0.5 size-2.5 scale-0 rounded-full bg-critical opacity-0 ring-2 ring-canvas transition-[scale,opacity] duration-200 ease-snap data-[unread=true]:scale-100 data-[unread=true]:opacity-100"
        />
        {bot.isMain && !unread ? (
          <IconStarSolid
            size={12}
            className="absolute -top-0.5 -right-0.5 text-caution"
          />
        ) : null}
      </IconButton>
    </Tooltip>
  );
}
