"use client";

import type { ChatStatus } from "ai";

import { BotMessage } from "~/app/(app)/bots/[botId]/_components/chat/bot-message";
import { DayStamp } from "~/app/(app)/bots/[botId]/_components/chat/day-stamp";
import { EmptyThread } from "~/app/(app)/bots/[botId]/_components/chat/empty-thread";
import { UserMessage } from "~/app/(app)/bots/[botId]/_components/chat/user-message";
import { useStickToBottom } from "~/app/(app)/bots/[botId]/_hooks/use-stick-to-bottom";
import type {
  ChatBot,
  ChatMessage,
} from "~/app/(app)/bots/[botId]/_utils/chat-message";
import type { ReplyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { IconButton } from "~/design-system/components/button";
import { ScrollArea } from "~/design-system/components/scroll-area";
import { IconArrowDown } from "~/design-system/icons";

/** The conversation, pinned to its newest line while a reply streams in, with a way back down after scrolling up. */
export function Thread({
  bot,
  messages,
  status,
  error,
  stoppedReplies,
  stoppedNote,
  reaction,
  onReply,
  typeOutId = null,
  onTyped,
}: {
  bot: ChatBot;
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | undefined;
  stoppedReplies: string[];
  stoppedNote: string;
  /** How the bot is reacting to the reply it just finished; it shows under that reply. */
  reaction: ReplyReaction;
  /** Quote a message in the composer. */
  onReply: (text: string) => void;
  /** A message to write out word by word: a new bot's first message as it arrives. */
  typeOutId?: string | null;
  /** Called once that message is all written out. */
  onTyped: () => void;
}) {
  const { state, scrollerRef, scrollToBottom } = useStickToBottom();
  const last = messages.at(-1);
  const streaming = status === "submitted" || status === "streaming";
  // Before the first chunk there is no reply yet; a placeholder row holds its place so nothing jumps.
  const awaitingReply = streaming && last?.role === "user";
  const showError = error !== undefined && !streaming;
  // One pass: a message starts a day when its local date differs from the last stamped message before it.
  const dayStartIds = messages.reduce<{
    previousDay?: string;
    ids: Set<string>;
  }>(
    (found, message) => {
      const sentAt = message.metadata?.createdAt;
      if (sentAt === undefined) return found;
      const day = new Date(sentAt).toDateString();
      if (day !== found.previousDay) found.ids.add(message.id);
      return { previousDay: day, ids: found.ids };
    },
    { ids: new Set() },
  ).ids;

  if (messages.length === 0)
    return <EmptyThread bot={bot} reaction={reaction} />;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1" viewportRef={scrollerRef} fade>
        <ol
          aria-label={`Conversation with ${bot.name}`}
          className="mx-auto flex w-full max-w-page-narrow flex-col gap-6 px-4 pt-4 pb-8 sm:px-6"
        >
          {messages.map((message) => {
            const sentAt = message.metadata?.createdAt;
            const stopped =
              stoppedReplies.includes(message.id) &&
              !message.metadata?.failureNote;
            const failed = showError && message.id === last?.id;
            return (
              <li key={message.id} className="flex flex-col gap-6">
                {sentAt !== undefined && dayStartIds.has(message.id) ? (
                  <DayStamp at={new Date(sentAt)} />
                ) : null}
                {message.role === "user" ? (
                  <>
                    <UserMessage
                      bot={bot}
                      message={message}
                      onReply={onReply}
                    />
                    {stopped ? (
                      <BotMessage
                        bot={bot}
                        message={null}
                        streaming={false}
                        note={stoppedNote}
                      />
                    ) : null}
                  </>
                ) : (
                  <BotMessage
                    bot={bot}
                    message={message}
                    streaming={streaming && message.id === last?.id}
                    reaction={message.id === last?.id ? reaction : null}
                    onReply={onReply}
                    onTyped={message.id === typeOutId ? onTyped : undefined}
                    note={failed ? error : stopped ? stoppedNote : undefined}
                  />
                )}
              </li>
            );
          })}
          {awaitingReply || (showError && last?.role === "user") ? (
            <li>
              <BotMessage
                bot={bot}
                message={null}
                streaming={awaitingReply}
                note={awaitingReply ? undefined : error}
              />
            </li>
          ) : null}
        </ol>
      </ScrollArea>
      {state.following ? null : (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <IconButton
            variant="secondary"
            size="md"
            aria-label={state.unseen ? "New messages" : "Jump to latest"}
            className="pointer-events-auto rounded-full shadow-medium"
            onClick={scrollToBottom}
          >
            <IconArrowDown />
          </IconButton>
        </div>
      )}
    </div>
  );
}
