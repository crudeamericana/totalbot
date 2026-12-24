"use client";

import { useQuery } from "@tanstack/react-query";

import { ImessageCard } from "~/app/(app)/settings/_components/imessage-card";
import { SlackCard } from "~/app/(app)/settings/_components/slack-card";
import { TelegramCard } from "~/app/(app)/settings/_components/telegram-card";
import { Button } from "~/design-system/components/button";
import { EmptyState } from "~/design-system/components/empty-state";
import { Spinner } from "~/design-system/components/spinner";
import { IconChatBubble } from "~/design-system/icons";
import { useTRPC } from "~/trpc/react";

/** One card per channel this app kept; `returnedFromSlack` is true when Composio has just sent the person back. */
export function ChannelList({
  returnedFromSlack,
}: {
  returnedFromSlack: boolean;
}) {
  const trpc = useTRPC();
  // Telegram links in another tab, so coming back to this one is when its card can turn connected.
  const list = useQuery(
    trpc.channels.list.queryOptions(undefined, {
      refetchOnWindowFocus: "always",
    }),
  );

  if (list.isPending) return <Spinner />;
  if (list.isError) {
    return (
      <EmptyState
        tone="critical"
        icon={<IconChatBubble />}
        title="Your channels didn't load"
        description={list.error.data?.userMessage}
        actions={<Button onClick={() => void list.refetch()}>Try again</Button>}
      />
    );
  }
  if (list.data.channels.length === 0) {
    return (
      <EmptyState
        className="rounded-box border border-dashed border-line"
        icon={<IconChatBubble />}
        title="No channels in this app"
        description="Run python setup.py again from your downloaded Totalbot folder to add iMessage, Telegram or Slack."
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {list.data.channels.map((channel) => {
        switch (channel.id) {
          case "slack":
            return (
              <SlackCard
                key={channel.id}
                connected={channel.connected}
                pending={channel.pending}
                returnedFromSlack={returnedFromSlack}
              />
            );
          case "imessage":
            return (
              <ImessageCard key={channel.id} connected={channel.connected} />
            );
          case "telegram":
            return (
              <TelegramCard key={channel.id} connected={channel.connected} />
            );
        }
      })}
    </div>
  );
}
