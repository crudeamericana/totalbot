import { describe, expect, it } from "vitest";

import { runDuration } from "~/app/(app)/bots/[botId]/_components/panel/_utils/run-duration";

const startedAt = new Date("2026-12-17T08:00:00Z");
const succeededAfter = (seconds: number) => ({
  status: "succeeded" as const,
  startedAt,
  finishedAt: new Date(startedAt.getTime() + seconds * 1000),
});

describe("runDuration", () => {
  it("counts seconds under a minute", () => {
    expect(runDuration(succeededAfter(42))).toBe("Took 42 s");
  });

  it("never says zero seconds", () => {
    expect(runDuration(succeededAfter(0.2))).toBe("Took 1 s");
  });

  it("rounds to minutes from a minute up", () => {
    expect(runDuration(succeededAfter(150))).toBe("Took 3 min");
  });

  it("shows no duration for a failed run", () => {
    expect(runDuration({ ...succeededAfter(0), status: "failed" })).toBeNull();
  });

  it("shows no duration before a run finishes", () => {
    expect(
      runDuration({ status: "running", startedAt, finishedAt: null }),
    ).toBeNull();
  });
});
