import { describe, expect, it } from "vitest";

import { firstMessageText } from "~/server/bots/first-message";

describe("firstMessageText", () => {
  it("greets the owner by first name and introduces the bot", () => {
    expect(firstMessageText({ botName: "Test", ownerName: "Riley Chen" })).toBe(
      "Hi Riley, I'm Test. What would you like me to help you with? It can be a one-off task or something you'd like me to handle regularly.",
    );
  });

  it("says plain hi when the owner has no name", () => {
    expect(
      firstMessageText({ botName: "Pip", ownerName: "  " }).startsWith(
        "Hi, I'm Pip.",
      ),
    ).toBe(true);
  });
});
