import { getToolOrDynamicToolName, isToolUIPart } from "ai";
import { AnimatePresence } from "motion/react";

import { ChatNote } from "~/app/(app)/bots/[botId]/_components/chat/chat-note";
import { MessageActions } from "~/app/(app)/bots/[botId]/_components/chat/message-actions";
import { MessageMarkdown } from "~/app/(app)/bots/[botId]/_components/chat/message-markdown";
import { ReplyIndicator } from "~/app/(app)/bots/[botId]/_components/chat/reply-indicator";
import { ToolActivity } from "~/app/(app)/bots/[botId]/_components/chat/tool-activity";
import { TypedMarkdown } from "~/app/(app)/bots/[botId]/_components/chat/typed-markdown";
import type {
  ChatBot,
  ChatMessage,
} from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { messageText } from "~/app/(app)/bots/[botId]/_utils/reply-quote";
import type { ReplyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { replySegments } from "~/app/(app)/bots/[botId]/_utils/reply-segments";
import { describeTool } from "~/app/(app)/bots/[botId]/_utils/tool-display";
import {
  toolName,
  toolRunning,
} from "~/app/(app)/bots/[botId]/_utils/tool-name";

/**
 * A reply in a bubble on the left: text as markdown, tool calls in order, and a failure or stop note where there is one.
 * `message` is null before the reply starts or when it never did. While it is on its way the bot itself waits in the thread.
 */
export function BotMessage({
  bot,
  message,
  streaming,
  note,
  reaction = null,
  onReply,
  onTyped,
}: {
  bot: ChatBot;
  message: ChatMessage | null;
  streaming: boolean;
  /** A note added under the reply on this page only: why it failed or that it was stopped. */
  note?: string;
  /** The bot's reaction to this reply once it is done: it stays under the reply a moment to show it. */
  reaction?: ReplyReaction;
  /** Quote this reply in the composer. */
  onReply?: (text: string) => void;
  /** Write the reply out word by word, as a new bot does with its first message; called once it is all out. */
  onTyped?: () => void;
}) {
  const parts = message?.parts ?? [];
  const typedIndex = parts.reduce(
    (found, part, index) => (part.type === "text" ? index : found),
    -1,
  );
  const noteIndex = message?.metadata?.failureNote
    ? parts.reduce(
        (found, part, index) => (part.type === "text" ? index : found),
        -1,
      )
    : -1;
  const lastIndex = parts.length - 1;
  // Tool rows show the work while the reply is on its way, and leave once it is done: the answer stays.
  // A tool still running is named by the indicator under the bubble instead.
  const drawsRow = (part: (typeof parts)[number]) =>
    streaming &&
    isToolUIPart(part) &&
    getToolOrDynamicToolName(part) !== "update_soul" &&
    !toolRunning(part);
  const shown = parts.some(
    (part) => (part.type === "text" && part.text !== "") || drawsRow(part),
  );
  const running = streaming
    ? parts.filter(isToolUIPart).filter(toolRunning).at(-1)
    : undefined;
  const status =
    running === undefined
      ? undefined
      : (describeTool(getToolOrDynamicToolName(running), running.input) ??
        `Using ${toolName(running)}`);
  const segments = replySegments(
    parts.map((part, index) => ({ part, index })),
    drawsRow,
    message?.id ?? "pending",
  );
  const text = message === null || streaming ? "" : messageText(message);
  // A reasoning-only reply has nothing to draw, and an empty bordered bubble would read as a glitch.
  if (!shown && !streaming && note === undefined) return null;
  return (
    <article
      aria-label={`${bot.name} said`}
      className="group/message flex flex-col items-start gap-2"
    >
      {/* Text sits in bubbles; tool calls sit between them as rows of their own, outside any bubble. */}
      {segments.map((segment) =>
        segment.kind === "tools" ? (
          <ul
            key={segment.key}
            aria-label="What it did"
            className="flex flex-col gap-1.5 pl-1"
          >
            {segment.items.map(({ part, key }) => (
              <li key={key}>
                <ToolActivity part={part} />
              </li>
            ))}
          </ul>
        ) : (
          <div
            key={segment.key}
            className="flex max-w-[85%] min-w-0 flex-col gap-3 rounded-bubble bg-bubble-bot px-4 py-3"
          >
            {segment.items.map(({ part, key, index }) =>
              index === noteIndex ? (
                <ChatNote key={key} text={part.text} />
              ) : onTyped !== undefined && index === typedIndex ? (
                <TypedMarkdown key={key} text={part.text} onDone={onTyped} />
              ) : (
                <MessageMarkdown
                  key={key}
                  text={part.text}
                  streaming={streaming && index === lastIndex}
                />
              ),
            )}
          </div>
        ),
      )}
      {text !== "" && onTyped === undefined && onReply !== undefined ? (
        <MessageActions text={text} onReply={onReply} className="-my-1" />
      ) : null}
      {note === undefined ? null : (
        <div className="max-w-[85%] min-w-0 rounded-bubble bg-bubble-bot px-4 py-3">
          <ChatNote text={note} />
        </div>
      )}
      {/* The bot stands in for its reply until there is one, then waits under it; after work it reacts there before it fades. */}
      <AnimatePresence>
        {streaming || reaction !== null ? (
          <ReplyIndicator
            key="indicator"
            bot={bot}
            status={status}
            reaction={streaming ? null : reaction}
          />
        ) : null}
      </AnimatePresence>
    </article>
  );
}
