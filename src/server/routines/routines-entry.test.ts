import { describe, expect, it, vi } from "vitest";
import { redis } from "~/server/clients/redis";
import { db } from "~/server/db";
import {
  runFiredRoutine,
  tickDueRoutines,
} from "~/server/routines/routines-entry";
import { sendRoutineFired } from "~/server/routines/send-routine-fired";

const fakes = vi.hoisted(() => ({ tick: vi.fn(), run: vi.fn() }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/clients/redis", () => ({ redis: {} }));
vi.mock("@vercel/queue", () => ({ send: vi.fn() }));
vi.mock("~/server/routines/tick-routines", () => ({
  tickRoutines: fakes.tick,
}));
vi.mock("~/server/routines/run-routine", () => ({ runRoutine: fakes.run }));

describe("routines entry", () => {
  it("ticks with the database, the sender and the current time", async () => {
    fakes.tick.mockResolvedValue({ queued: 0 });
    await tickDueRoutines();
    expect(fakes.tick).toHaveBeenCalledWith({
      db,
      sendRoutineFired,
      now: expect.any(Date),
    });
  });

  it("runs the fired message with the database and Redis", async () => {
    const message = {
      routineId: "routine-1",
      dueAt: "2027-01-01T08:00:00.000Z",
      claimedAt: "2027-01-01T08:07:00.000Z",
    };
    fakes.run.mockResolvedValue("ran");
    await runFiredRoutine(message);
    expect(fakes.run).toHaveBeenCalledWith(message, {
      db,
      store: redis,
      now: expect.any(Date),
    });
  });
});
