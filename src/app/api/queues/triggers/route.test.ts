import { beforeAll, describe, expect, it, vi } from "vitest";
import { log } from "~/server/clients/log";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";
import { TriggerRetryError } from "~/server/triggers/errors";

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
vi.mock("~/server/triggers/triggers-entry", () => ({
  runFiredTrigger: fakes.run,
}));

const message = {
  subscriptionId: "subscription-1",
  webhookId: "webhook-1",
  receivedAt: "2027-01-01T08:00:00.000Z",
  event: {
    triggerSlug: "GITHUB_PUSH",
    toolkitSlug: "github",
    payloadText: "{}",
  },
};

describe("POST /api/queues/triggers", () => {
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
      fakes.handler.current({ subscriptionId: 1 }),
    ).resolves.toBeUndefined();
    expect(fakes.run).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledOnce();
  });

  it("rethrows TriggerRetryError so Queues redelivers", async () => {
    fakes.run.mockRejectedValue(new TriggerRetryError());
    await expect(fakes.handler.current(message)).rejects.toBeInstanceOf(
      TriggerRetryError,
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
