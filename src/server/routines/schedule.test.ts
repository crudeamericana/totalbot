import { describe, expect, it } from "vitest";
import {
  InvalidCronError,
  InvalidTimeZoneError,
  RoutineTooFrequentError,
} from "~/server/routines/errors";
import {
  checkRoutineSchedule,
  nextOccurrence,
} from "~/server/routines/schedule";

describe("checkRoutineSchedule", () => {
  it("rejects a cron that runs every 5 minutes", () => {
    expect(() =>
      checkRoutineSchedule({ cron: "*/5 * * * *", timezone: "UTC" }),
    ).toThrow(RoutineTooFrequentError);
  });

  it("rejects a cron that fires in bursts", () => {
    expect(() =>
      checkRoutineSchedule({ cron: "0,5 8 * * *", timezone: "UTC" }),
    ).toThrow(RoutineTooFrequentError);
  });

  it("accepts every 15 minutes", () => {
    expect(() =>
      checkRoutineSchedule({ cron: "*/15 * * * *", timezone: "UTC" }),
    ).not.toThrow();
  });

  it("rejects an invalid cron", () => {
    expect(() =>
      checkRoutineSchedule({ cron: "not a cron", timezone: "UTC" }),
    ).toThrow(InvalidCronError);
  });

  it("rejects an unknown time zone", () => {
    expect(() =>
      checkRoutineSchedule({ cron: "0 8 * * *", timezone: "Mars/Base" }),
    ).toThrow(InvalidTimeZoneError);
  });
});

describe("nextOccurrence", () => {
  it("returns a real instant when the local time does not exist", () => {
    const after = new Date("2027-03-14T05:00:00Z");
    const next = nextOccurrence({
      cron: "30 2 * * *",
      timezone: "America/Toronto",
      after,
    });
    expect(next.getTime()).toBeGreaterThan(after.getTime());
    expect(next.getTime()).toBeLessThan(
      new Date("2027-03-15T08:00:00Z").getTime(),
    );
  });

  it("skips the weekend", () => {
    const next = nextOccurrence({
      cron: "0 8 * * 1-5",
      timezone: "America/Toronto",
      after: new Date("2026-12-18T14:00:00Z"),
    });
    expect(next.toISOString()).toBe("2026-12-21T13:00:00.000Z");
  });
});
