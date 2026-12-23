import { describe, expect, it } from "vitest";

import { replyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";

const reply = (toolNames: string[]): ChatMessage => ({
  id: "m",
  role: "assistant",
  parts: [
    ...toolNames.map((name) => ({
      type: "dynamic-tool" as const,
      toolName: name,
      toolCallId: name,
      state: "output-available" as const,
      input: {},
      output: {},
    })),
    { type: "text" as const, text: "Done." },
  ],
});

// A thread where the bot has already done some work, so no reply in it is its first task.
const worked = [reply(["earlier"])];

describe("replyReaction", () => {
  it("marks the bot's first task as a milestone, however small", () => {
    expect(replyReaction(reply(["a"]), [])).toBe("milestone");
    expect(
      replyReaction(reply(["a"]), [reply([]), reply(["update_soul"])]),
    ).toBe("milestone");
    expect(replyReaction(reply([]), [])).toBeNull();
  });

  it("does nothing for a reply with no tool calls", () => {
    expect(replyReaction(reply([]), worked)).toBeNull();
  });

  it("is happy after one or two tool calls", () => {
    expect(replyReaction(reply(["a"]), worked)).toBe("happy");
    expect(replyReaction(reply(["a", "b"]), worked)).toBe("happy");
  });

  it("celebrates after more than two", () => {
    expect(replyReaction(reply(["a", "b", "c"]), worked)).toBe("celebrating");
  });

  it("does not count the bot changing its own soul", () => {
    expect(replyReaction(reply(["update_soul"]), worked)).toBeNull();
    expect(replyReaction(reply(["update_soul", "a", "b"]), worked)).toBe(
      "happy",
    );
  });
});
