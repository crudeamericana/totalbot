import { describe, expect, it } from "vitest";
import { describeSchedule } from "~/server/routines/describe-schedule";

describe("describeSchedule", () => {
  it.each([
    ["0 8 * * 1-5", "Weekdays at 8:00"],
    ["0 9 * * *", "Every day at 9:00"],
    ["0 16 * * 5", "Fridays at 16:00"],
    ["*/30 * * * *", "Every 30 minutes"],
    ["*/20 * * * *", "Every 20 minutes"],
    ["*/45 * * * *", "*/45 * * * *"],
    ["15 3 1 * *", "15 3 1 * *"],
  ])("describes %s", (cron, expected) => {
    expect(describeSchedule(cron)).toBe(expected);
  });
});
