import { describe, expect, it } from "vitest";

import { replySegments } from "~/app/(app)/bots/[botId]/_utils/reply-segments";
import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";

type Part = ChatMessage["parts"][number];

const text = (value: string): Part => ({ type: "text", text: value });
const tool = (name: string): Part => ({
  type: "dynamic-tool",
  toolName: name,
  toolCallId: name,
  state: "output-available",
  input: {},
  output: {},
});

const kinds = (parts: Part[], showsTool = () => true) =>
  replySegments(
    parts.map((part, index) => ({ part, index })),
    showsTool,
    "m",
  ).map((segment) => [segment.kind, segment.items.map(({ index }) => index)]);

describe("replySegments", () => {
  it("keeps text before and after a tool call in separate bubbles", () => {
    expect(
      kinds([text("Looking"), tool("search"), tool("read"), text("Found it")]),
    ).toEqual([
      ["text", [0]],
      ["tools", [1, 2]],
      ["text", [3]],
    ]);
  });

  it("skips empty text and tools it is told to hide, joining what is around them", () => {
    expect(
      kinds(
        [text("One"), text(""), tool("update_soul"), text("Two")],
        () => false,
      ),
    ).toEqual([["text", [0, 3]]]);
  });
});
