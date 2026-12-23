import { describe, expect, it } from "vitest";

import { triggerDescription } from "~/app/(app)/bots/[botId]/_components/panel/_utils/trigger-description";

describe("triggerDescription", () => {
  it("is the instructions alone when the output stays in the thread", () => {
    expect(
      triggerDescription({
        instructions: "Summarize each new email",
        channelNames: [],
      }),
    ).toBe("Summarize each new email");
  });

  it("puts the channels before the instructions", () => {
    expect(
      triggerDescription({
        instructions: "Summarize each new email",
        channelNames: ["Telegram", "Slack"],
      }),
    ).toBe("To Telegram and Slack: Summarize each new email");
  });
});
