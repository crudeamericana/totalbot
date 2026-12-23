import { beforeAll, describe, expect, it, vi } from "vitest";
import { log } from "~/server/clients/log";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";
import { RoutineRetryError } from "~/server/routines/errors";

const fakes = vi.hoisted(() => ({
  run: vi.fn(),
  handler: { current: async (_body: object) => {} },
}));
vi.mock("@vercel/queue", () => ({
  handleCallback: (handler: (body: object) => Promise<void>) => {
    fakes.handler.current = handler;
    return handler;
  },
}));
vi.mock("~/server/routines/routines-entry", () => ({
  runFiredRoutine: fakes.run,
}));

const message = {
  routineId: "routine-1",
  dueAt: "2027-01-01T08:00:00.000Z",
  claimedAt: "2027-01-01T08:07:00.000Z",
};

describe("POST /api/queues/routines", () => {
  beforeAll(async () => {
    await import("./route");
  });

  it("passes a parsed message to the run", async () => {
    fakes.run.mockResolvedValue("ran");
    await fakes.handler.current(message);
    expect(fakes.run).toHaveBeenCalledWith(message);
  });

  it("acknowledges a malformed body without running", async () => {
    fakes.run.mockClear();
    const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);
    await expect(
      fakes.handler.current({ routineId: 1 }),
    ).resolves.toBeUndefined();
    expect(fakes.run).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledOnce();
  });

  it("rethrows RoutineRetryError so Queues redelivers", async () => {
    fakes.run.mockRejectedValue(new RoutineRetryError());
    await expect(fakes.handler.current(message)).rejects.toBeInstanceOf(
      RoutineRetryError,
    );
  });

  it("rethrows any other failure", async () => {
    fakes.run.mockRejectedValue(new Error("redis down"));
    await expect(fakes.handler.current(message)).rejects.toThrow("redis down");
  });

  it("keeps maxDuration equal to the turn limit", async () => {
    const { maxDuration } = await import("./route");
    expect(maxDuration).toBe(turnMaxDurationSeconds);
  });
});
