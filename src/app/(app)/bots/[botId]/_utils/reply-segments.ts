import { isToolUIPart } from "ai";
import type { DynamicToolUIPart, TextUIPart, ToolUIPart } from "ai";

import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";

type Part = ChatMessage["parts"][number];
type Indexed = { part: Part; index: number };

/** A run of a reply's parts: its text, drawn in one bubble, or its tool calls, drawn as rows outside it. */
export type ReplySegment =
  | {
      kind: "text";
      key: string;
      items: { part: TextUIPart; index: number; key: string }[];
    }
  | {
      kind: "tools";
      key: string;
      items: {
        part: ToolUIPart | DynamicToolUIPart;
        index: number;
        key: string;
      }[];
    };

/**
 * Splits a reply into runs of text and runs of tool calls, in order, so text that comes after a tool call
 * starts a new bubble. Parts that draw nothing (empty text, reasoning, calls `showsTool` hides) are skipped.
 */
export const replySegments = (
  parts: Indexed[],
  showsTool: (part: Part) => boolean,
  messageId: string,
): ReplySegment[] =>
  parts.reduce<ReplySegment[]>((segments, { part, index }) => {
    const key = `${messageId}-${index}`;
    const last = segments.at(-1);
    if (part.type === "text" && part.text !== "") {
      if (last?.kind === "text") last.items.push({ part, index, key });
      else segments.push({ kind: "text", key, items: [{ part, index, key }] });
    } else if (isToolUIPart(part) && showsTool(part)) {
      if (last?.kind === "tools") last.items.push({ part, index, key });
      else segments.push({ kind: "tools", key, items: [{ part, index, key }] });
    }
    return segments;
  }, []);
