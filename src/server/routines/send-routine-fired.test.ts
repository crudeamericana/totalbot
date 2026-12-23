import { describe, expect, it, vi } from "vitest";
import { sendRoutineFired } from "~/server/routines/send-routine-fired";

const fakes = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@vercel/queue", () => ({ send: fakes.send }));

describe("sendRoutineFired", () => {
  it("sends on the routine-runs topic with an idempotency key", async () => {
    const message = {
      routineId: "routine-1",
      dueAt: "2027-01-01T08:00:00.000Z",
      claimedAt: "2027-01-01T08:07:00.000Z",
    };
    await sendRoutineFired(message);
    expect(fakes.send).toHaveBeenCalledWith("routine-runs", message, {
      idempotencyKey: "routine-1:2027-01-01T08:00:00.000Z",
    });
  });
});
