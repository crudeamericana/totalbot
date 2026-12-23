import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "~/server/clients/rate-limit";
import { botLockTtlMilliseconds } from "~/server/clients/turn-limits";
import { createRedisStoreForUrl } from "~/server/clients/redis";
import { RedisUnavailableError } from "~/server/clients/errors";
import { BotBusyError, RateLimitedError } from "~/server/errors";
import { createFakeRedis } from "~/server/testing/fake-redis";

const startOfHour = Date.parse("2026-12-13T10:00:00Z");

const setup = () => {
  const fake = createFakeRedis({ now: startOfHour });
  const limiter = createRateLimiter(fake.store, () => fake.clock.now);
  return { ...fake, ...limiter };
};

const callTimes = (count: number, call: () => Promise<void>) =>
  Array.from({ length: count }).reduce<Promise<void>>(
    (previous) => previous.then(call),
    Promise.resolve(),
  );

const deferred = () => {
  const handlers: { resolve: (value: string) => void } = {
    resolve: () => undefined,
  };
  const promise = new Promise<string>((resolve) => {
    handlers.resolve = resolve;
  });
  return { promise, resolve: (value: string) => handlers.resolve(value) };
};

const nova = { id: "bot_1", name: "Nova" };
const juno = { id: "bot_2", name: "Juno" };

const warnings = () => vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => vi.restoreAllMocks());

describe("enforceRateLimit", () => {
  it("allows calls up to the policy limit", async () => {
    const { enforceRateLimit } = setup();
    await callTimes(200, () => enforceRateLimit("model-step", "owner_1"));
  });

  it("rate limit error says when to retry", async () => {
    const { enforceRateLimit, clock } = setup();
    await callTimes(200, () => enforceRateLimit("model-step", "owner_1"));
    clock.now += 20 * 60 * 1000;
    const error = await enforceRateLimit("model-step", "owner_1").catch(
      (caught) => caught,
    );
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error.retryAt).toEqual(new Date("2026-12-13T11:00:00Z"));
    expect(error.userMessage).toBe(
      "You've hit the limit for now. Try again in about 40 minutes.",
    );
  });

  it("counts each owner and policy separately", async () => {
    const { enforceRateLimit } = setup();
    await callTimes(200, () => enforceRateLimit("model-step", "owner_1"));
    await enforceRateLimit("model-step", "owner_2");
    await enforceRateLimit("routine-create", "owner_1");
  });

  it("starts a new window after the old one ends", async () => {
    const { enforceRateLimit, clock } = setup();
    await callTimes(200, () => enforceRateLimit("model-step", "owner_1"));
    clock.now += 60 * 60 * 1000;
    await enforceRateLimit("model-step", "owner_1");
  });

  it("limits routine creation per day and model steps at 200 an hour", async () => {
    const { enforceRateLimit } = setup();
    await callTimes(200, () => enforceRateLimit("model-step", "owner_1"));
    await expect(enforceRateLimit("model-step", "owner_1")).rejects.toThrow(
      RateLimitedError,
    );
    await callTimes(20, () => enforceRateLimit("routine-create", "owner_1"));
    const error = await enforceRateLimit("routine-create", "owner_1").catch(
      (caught) => caught,
    );
    expect(error.retryAt).toEqual(new Date("2026-12-14T10:00:00Z"));
    expect(error.userMessage).toBe(
      "You've hit the limit for now. Try again in about 24 hours.",
    );
  });

  it("repairs a counter that lost its expiry", async () => {
    const { enforceRateLimit, store, entries } = setup();
    entries.set("botstack:rate-limit:model-step:owner_1", {
      value: "1",
      expiresAt: null,
    });
    await enforceRateLimit("model-step", "owner_1");
    expect(await store.pTTL("botstack:rate-limit:model-step:owner_1")).toBe(
      60 * 60 * 1000,
    );
  });

  it("fails open and logs once when a Redis command fails", async () => {
    const warn = warnings();
    const { store } = setup();
    const failing = createRateLimiter({
      ...store,
      incrementWithExpiry: () =>
        Promise.reject(new Error("redis://secret@host broke")),
    });
    await expect(
      failing.enforceRateLimit("model-step", "owner_1"),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0]?.[0]);
    expect(logged).toContain('"policy":"model-step"');
    expect(logged).toContain('"ownerId":"owner_1"');
    expect(logged).toContain('"errorCode":"Error"');
    expect(logged).not.toContain("secret");
  });

  it("fails open when Redis is down", async () => {
    const warn = warnings();
    const down = createRateLimiter(
      createRedisStoreForUrl("redis://127.0.0.1:1", 200),
    );
    await expect(
      down.enforceRateLimit("model-step", "owner_1"),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("127.0.0.1");
  });
});

describe("withBotLock", () => {
  it("withBotLock rejects a second holder", async () => {
    const { withBotLock } = setup();
    const release = deferred();
    const first = withBotLock(nova, () => release.promise);
    const second = await withBotLock(nova, async () => "never").catch(
      (caught) => caught,
    );
    expect(second).toBeInstanceOf(BotBusyError);
    expect(second.userMessage).toBe(
      "Nova is still working on your last message.",
    );
    release.resolve("done");
    expect(await first).toBe("done");
  });

  it("does not block a different bot", async () => {
    const { withBotLock } = setup();
    const release = deferred();
    const first = withBotLock(nova, () => release.promise);
    expect(await withBotLock(juno, async () => "ok")).toBe("ok");
    release.resolve("done");
    await first;
  });

  it("releases the lock when the work throws", async () => {
    const { withBotLock } = setup();
    await expect(
      withBotLock(nova, () => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(await withBotLock(nova, async () => "again")).toBe("again");
  });

  it("frees a lock whose holder never released it after the TTL", async () => {
    const { withBotLock, clock } = setup();
    const stuck = deferred();
    void withBotLock(nova, () => stuck.promise);
    clock.now += botLockTtlMilliseconds + 1;
    expect(await withBotLock(nova, async () => "recovered")).toBe("recovered");
  });

  it("never releases a lock another holder took after the TTL", async () => {
    const warn = warnings();
    const { withBotLock, clock, entries } = setup();
    const slow = deferred();
    const slowRun = withBotLock(nova, () => slow.promise);
    clock.now += botLockTtlMilliseconds + 1;
    const second = deferred();
    const secondRun = withBotLock(nova, () => second.promise);
    slow.resolve("slow done");
    await slowRun;
    expect(entries.has("botstack:bot-lock:bot_1")).toBe(true);
    await expect(withBotLock(nova, async () => "x")).rejects.toThrow(
      BotBusyError,
    );
    second.resolve("second done");
    await secondRun;
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "Bot lock was no longer held at release",
    );
    expect(String(warn.mock.calls[0]?.[0])).toContain('"botId":"bot_1"');
  });

  it("frees the lock when the acquire reply is lost", async () => {
    warnings();
    const info = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const { store, entries, clock } = setup();
    const lossy = createRateLimiter({
      ...store,
      setIfAbsent: async (key, value, ttl) => {
        await store.setIfAbsent(key, value, ttl);
        throw new Error("reply lost");
      },
    });
    await expect(lossy.withBotLock(nova, async () => "x")).rejects.toThrow(
      RedisUnavailableError,
    );
    await vi.waitFor(() =>
      expect(entries.has("botstack:bot-lock:bot_1")).toBe(false),
    );
    expect(clock.now).toBe(startOfHour);
    expect(String(info.mock.calls[0]?.[0])).toContain(
      "Bot lock from a failed acquire was freed",
    );
  });

  it("does not fail open: a Redis outage stops the turn", async () => {
    warnings();
    const down = createRateLimiter(
      createRedisStoreForUrl("redis://127.0.0.1:1", 200),
    );
    const run = vi.fn(async () => "ran");
    const error = await down.withBotLock(nova, run).catch((caught) => caught);
    expect(error).toBeInstanceOf(RedisUnavailableError);
    expect(error.userMessage).toBe(
      "This bot can't reply right now. Try again in a minute.",
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("acquireBotLock", () => {
  it("holds the lock until release, then frees it", async () => {
    const { acquireBotLock } = setup();
    const lock = await acquireBotLock(nova);
    await expect(acquireBotLock(nova)).rejects.toThrow(BotBusyError);
    await lock.release();
    const again = await acquireBotLock(nova);
    await again.release();
  });

  it("a second release is a no-op and never frees a later holder", async () => {
    const { acquireBotLock } = setup();
    const first = await acquireBotLock(nova);
    await first.release();
    const second = await acquireBotLock(nova);
    await first.release();
    await expect(acquireBotLock(nova)).rejects.toThrow(BotBusyError);
    await second.release();
  });
});

describe("Redis keys", () => {
  it("every key the limiter and lock write starts with botstack:", async () => {
    const { enforceRateLimit, acquireBotLock, entries } = setup();
    await enforceRateLimit("model-step", "owner_1");
    await acquireBotLock(nova);
    expect([...entries.keys()]).toEqual([
      "botstack:rate-limit:model-step:owner_1",
      "botstack:bot-lock:bot_1",
    ]);
  });
});
