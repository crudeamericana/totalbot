import { describe, expect, it } from "vitest";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";

const now = new Date("2026-12-13T12:00:00Z");
const secondsAgo = (seconds: number) =>
  new Date(now.getTime() - seconds * 1000);

describe("effectiveRunStatus", () => {
  it("keeps a running run running for the route's whole maxDuration", () => {
    expect(
      effectiveRunStatus(
        { status: "running", startedAt: secondsAgo(turnMaxDurationSeconds) },
        now,
      ),
    ).toBe("running");
  });

  it("counts a running run older than maxDuration plus a minute as failed", () => {
    expect(turnMaxDurationSeconds).toBe(300);
    expect(
      effectiveRunStatus(
        { status: "running", startedAt: secondsAgo(361) },
        now,
      ),
    ).toBe("failed");
    expect(
      effectiveRunStatus(
        { status: "running", startedAt: secondsAgo(359) },
        now,
      ),
    ).toBe("running");
  });

  it("leaves finished runs as they are", () => {
    expect(
      effectiveRunStatus(
        { status: "succeeded", startedAt: secondsAgo(3600) },
        now,
      ),
    ).toBe("succeeded");
  });
});
