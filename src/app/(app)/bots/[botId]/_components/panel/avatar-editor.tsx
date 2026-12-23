"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { AvatarPicker } from "~/app/(app)/_components/avatar-picker";
import { useBotMood } from "~/app/(app)/_hooks/use-bot-mood";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Button } from "~/design-system/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/design-system/components/popover";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconPen } from "~/design-system/icons";
import type { BotPalette, BotShape } from "~/generated/prisma/enums";
import { useTRPC } from "~/trpc/react";

type Look = { palette: BotPalette; shape: BotShape };

/**
 * The bot's avatar at the top of its panel. Hovering shows a pen; clicking opens the shapes and colors
 * under it, and each pick is saved at once. Reset puts back the look it had when the picker opened.
 */
export function AvatarEditor({ bot }: { bot: ChatBot }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  // The same thinking and reactions as the header and sidebar, from the chat open on this page.
  const mood = useBotMood(bot.id);
  const saved: Look = { palette: bot.palette, shape: bot.shape };
  // Shown at once while the save is on its way, so picking feels instant.
  const [shown, setShown] = useState<Look | null>(null);
  const [openedWith, setOpenedWith] = useState<Look>(saved);
  const look = shown ?? saved;
  const save = useMutation(
    trpc.bots.update.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(trpc.bots.list.queryFilter());
        setShown(null);
      },
      onError: (error) => {
        setShown(null);
        showFailure(error);
      },
    }),
  );
  const pick = (next: Look) => {
    setShown(next);
    save.mutate({ botId: bot.id, ...next });
  };
  const changed =
    look.palette !== openedWith.palette || look.shape !== openedWith.shape;

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setOpenedWith(saved);
      }}
    >
      <Tooltip content="Edit avatar">
        <PopoverTrigger
          aria-label="Edit avatar"
          className="group relative flex size-40 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className="transition-opacity duration-150 ease-snap group-hover:opacity-40 group-focus-visible:opacity-40">
            <BotAvatar
              palette={look.palette}
              shape={look.shape}
              size={160}
              state={mood ?? "idle"}
              working={mood === "thinking"}
              // The panel's bot is the one you are with, so it keeps an eye on the pointer anywhere on the page.
              hovered
            />
          </span>
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-ink opacity-0 transition-opacity duration-150 ease-snap group-hover:opacity-100 group-focus-visible:opacity-100 [&_svg]:size-6">
            <IconPen />
          </span>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-80 gap-3">
        <div className="flex items-center justify-between">
          <PopoverTitle>Avatar</PopoverTitle>
          <Button
            size="sm"
            variant="ghost"
            disabled={!changed}
            onClick={() => pick(openedWith)}
          >
            Reset
          </Button>
        </div>
        <AvatarPicker
          palette={look.palette}
          shape={look.shape}
          onPalette={(palette) => pick({ ...look, palette })}
          onShape={(shape) => pick({ ...look, shape })}
        />
      </PopoverContent>
    </Popover>
  );
}
