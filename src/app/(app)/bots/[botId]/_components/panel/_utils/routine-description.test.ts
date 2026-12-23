import { describe, expect, it } from "vitest";

import { routineDescription } from "~/app/(app)/bots/[botId]/_components/panel/_utils/routine-description";

describe("routineDescription", () => {
  it("is the schedule alone when the output stays in the thread", () => {
    expect(
      routineDescription({ schedule: "Weekdays at 8:00", channelNames: [] }),
    ).toBe("Weekdays at 8:00");
  });

  it("names the one channel the output goes to", () => {
    expect(
      routineDescription({
        schedule: "Weekdays at 8:00",
        channelNames: ["Telegram"],
      }),
    ).toBe("Weekdays at 8:00, to Telegram");
  });

  it("joins several channels in words", () => {
    expect(
      routineDescription({
        schedule: "Every day at 9:00",
        channelNames: ["Slack", "iMessage", "Telegram"],
      }),
    ).toBe("Every day at 9:00, to Slack, iMessage, and Telegram");
  });
});
