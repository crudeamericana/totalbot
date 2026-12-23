import { notFound, redirect } from "next/navigation";

import { WebChat } from "~/app/(app)/bots/[botId]/_components/chat/web-chat";
import { TurnStoppedError } from "~/server/agent/errors";
import { getSession } from "~/server/better-auth/server";
import { loadWebChat } from "~/server/channels/web-chat";
import { HydrateClient, prefetch, trpc } from "~/trpc/server";

export default async function BotChatPage({
  params,
}: {
  params: Promise<{ botId: string }>;
}) {
  const session = await getSession();
  if (session === null) redirect("/");
  // Loaded here so the user's message survives a reload mid-reply; the reply itself resumes from Redis.
  const chat = await loadWebChat({
    ownerId: session.user.id,
    botId: (await params).botId,
  });
  if (chat === null) notFound();
  // The panel renders on the server even while closed, so its data is prefetched.
  // No accounts prefetch: Composio latency must not delay the chat, so the Apps tab loads them itself.
  await Promise.all([
    prefetch(trpc.routines.list.queryOptions({ botId: chat.bot.id })),
    prefetch(trpc.triggers.list.queryOptions({ botId: chat.bot.id })),
    prefetch(trpc.runs.list.queryOptions({ botId: chat.bot.id })),
    prefetch(trpc.memory.list.queryOptions({ botId: chat.bot.id })),
    // Read again after loading the chat marked it read, so the rail drops this bot's unread marker.
    prefetch(trpc.bots.list.queryOptions()),
  ]);
  return (
    <HydrateClient>
      <WebChat
        bot={chat.bot}
        threadId={chat.threadId}
        initialMessages={chat.messages}
        stoppedNote={new TurnStoppedError().userMessage}
      />
    </HydrateClient>
  );
}
