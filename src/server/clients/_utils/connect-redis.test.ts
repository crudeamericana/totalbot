import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectRedis } from "~/server/clients/_utils/connect-redis";

const client = vi.hoisted(() => ({
  connect: vi.fn(async () => undefined),
  on: vi.fn(),
  eval: vi.fn(async () => 3),
  multi: vi.fn(() => {
    throw new Error("MULTI with PEXPIRE NX needs Redis 7");
  }),
}));

vi.mock("redis", () => ({ createClient: () => client }));

describe("connectRedis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("counts a rate-limit window with one Lua script that every Redis version runs", async () => {
    const connection = await connectRedis("redis://localhost:6379", 1000);

    await expect(
      connection.incrementWithExpiry("botstack:rate-limit:x", 60_000),
    ).resolves.toBe(3);

    expect(client.multi).not.toHaveBeenCalled();
    expect(client.eval).toHaveBeenCalledWith(
      expect.stringMatching(/incr[\s\S]*pexpire/),
      { keys: ["botstack:rate-limit:x"], arguments: ["60000"] },
    );
    expect(client.eval).not.toHaveBeenCalledWith(
      expect.stringMatching(/\bNX\b/),
      expect.anything(),
    );
  });
});
