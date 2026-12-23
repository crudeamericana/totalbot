import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  tick: vi.fn(),
  handler: { current: async () => {} },
}));
vi.mock("@vercel/schedules", () => ({
  handleSchedule: (handler: () => Promise<void>) => {
    fakes.handler.current = handler;
    return handler;
  },
}));
vi.mock("~/server/routines/routines-entry", () => ({
  tickDueRoutines: fakes.tick,
}));

describe("POST /api/routines/tick", () => {
  it("runs the tick", async () => {
    await import("./route");
    await fakes.handler.current();
    expect(fakes.tick).toHaveBeenCalledOnce();
  });
});
