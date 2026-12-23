import { describe, expect, it } from "vitest";

import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import {
  messageText,
  quotePreview,
  splitQuote,
  withQuote,
} from "~/app/(app)/bots/[botId]/_utils/reply-quote";

describe("reply quotes", () => {
  it("copies a message's text parts and nothing else", () => {
    const message: ChatMessage = {
      id: "m",
      role: "assistant",
      parts: [
        { type: "text", text: "First. " },
        {
          type: "dynamic-tool",
          toolName: "GMAIL_SEND",
          toolCallId: "t",
          state: "output-available",
          input: {},
          output: {},
        },
        { type: "text", text: "Second." },
      ],
    };
    expect(messageText(message)).toBe("First.\n\nSecond.");
  });

  it("keeps a quote to one line and cuts a long one", () => {
    expect(quotePreview("one\n\ntwo")).toBe("one two");
    expect(quotePreview("x".repeat(400))).toHaveLength(281);
  });

  it("sends a reply as a block quote and reads it back apart", () => {
    const sent = withQuote("The meeting is at 3.", "Move it to 4?");
    expect(sent).toBe("> The meeting is at 3.\n\nMove it to 4?");
    expect(splitQuote(sent)).toEqual({
      quote: "The meeting is at 3.",
      body: "Move it to 4?",
    });
  });

  it("leaves a message without a quote as it is", () => {
    expect(splitQuote("Hello\n\nthere")).toEqual({
      quote: null,
      body: "Hello\n\nthere",
    });
  });
});
