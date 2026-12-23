import { getToolOrDynamicToolName, isToolUIPart } from "ai";

import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";

/**
 * How the bot reacts to a reply it finished: nothing for plain talk, happy for a little work, a
 * celebration for a lot, and a milestone (along the Composio mark) for its first task ever.
 */
export type ReplyReaction = "happy" | "celebrating" | "milestone" | null;

/** Calls to its own soul file are the bot changing itself, not work it did for you, so they are not counted. */
const workCalls = (message: ChatMessage) =>
  message.parts.filter(
    (part) =>
      isToolUIPart(part) && getToolOrDynamicToolName(part) !== "update_soul",
  ).length;

/** `earlier` is the thread before this reply: a reply with work after none is the bot's first task. */
export const replyReaction = (
  message: ChatMessage,
  earlier: ChatMessage[],
): ReplyReaction => {
  const calls = workCalls(message);
  if (calls === 0) return null;
  const firstTask = earlier.every(
    (before) => before.role !== "assistant" || workCalls(before) === 0,
  );
  if (firstTask) return "milestone";
  return calls <= 2 ? "happy" : "celebrating";
};

/** How long each reaction shows: the happy hop, or one full celebration spin and a beat after it. */
export const reactionMilliseconds = {
  happy: 2000,
  celebrating: 4200,
  milestone: 4200,
} as const;
