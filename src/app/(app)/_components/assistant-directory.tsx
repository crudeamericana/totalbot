"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { CreateBotDialog } from "~/app/(app)/_components/create-bot-dialog";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { Button } from "~/design-system/components/button";
import { useTRPC } from "~/trpc/react";

export function AssistantDirectory() {
  const trpc = useTRPC();
  const bots = useQuery(trpc.bots.list.queryOptions());
  const [creating, setCreating] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {bots.isPending ? <p role="status">Loading assistants…</p> : null}
      {bots.isError ? (
        <Button onClick={() => void bots.refetch()}>Try again</Button>
      ) : null}
      {bots.data?.length === 0 ? (
        <Button variant="primary" render={<Link href="/bots/new" />}>
          Start ZipBot first
        </Button>
      ) : null}
      {bots.data?.map((bot) => (
        <Link
          key={bot.id}
          href={`/bots/${bot.id}`}
          className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:bg-wash"
        >
          <BotAvatar
            palette={bot.palette}
            shape={bot.shape}
            size={48}
            state="static"
          />
          <span className="min-w-0 flex-1 truncate text-ink">{bot.name}</span>
          <span className="text-caption text-ink-secondary">
            {bot.isMain ? "Main assistant" : "Extra assistant"}
            {bot.unread ? " · New message" : ""}
          </span>
        </Link>
      ))}
      {bots.data?.some((bot) => bot.isMain) ? (
        <Button onClick={() => setCreating(true)}>
          Add an extra assistant
        </Button>
      ) : null}
      <CreateBotDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
