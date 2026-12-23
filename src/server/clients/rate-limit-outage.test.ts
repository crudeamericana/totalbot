import { afterEach, describe, expect, it, vi } from "vitest";
import {
  releaseMaxAttempts,
  releaseRetryMilliseconds,
} from "~/server/clients/_utils/release-after-failed-acquire";
import { RedisUnavailableError } from "~/server/clients/errors";
import { createRateLimiter } from "~/server/clients/rate-limit";
import type { RedisStore } from "~/server/clients/redis";
import { botLockTtlMilliseconds } from "~/server/clients/turn-limits";
import { createFakeRedis } from "~/server/testing/fake-redis";

const nova = { id: "bot_1", name: "Nova" };
const lockKey = "botstack:bot-lock:bot_1";

// A paused Redis: every command times out, and a SET sent meanwhile runs when it resumes.
const pausedRedis = () => {
  const fake = createFakeRedis({ now: Date.parse("2026-12-13T10:00:00Z") });
  const state: { paused: boolean; queued: (() => Promise<boolean>)[] } = {
    paused: true,
    queued: [],
  };
  const timedOut = () => Promise.reject(new Error("redis command timed out"));
  const store: RedisStore = {
    ...fake.store,
    setIfAbsent: (key, value, ttl) => {
      if (!state.paused) return fake.store.setIfAbsent(key, value, ttl);
      state.queued.push(() => fake.store.setIfAbsent(key, value, ttl));
      return timedOut();
    },
    deleteIfEquals: (key, value) =>
      state.paused ? timedOut() : fake.store.deleteIfEquals(key, value),
  };
  const resume = async () => {
    state.paused = false;
    await Promise.all(state.queued.map((run) => run()));
  };
  // The SET never reached Redis, so nothing runs when it comes back.
  const resumeWithoutQueued = async () => {
    state.queued = [];
    await resume();
  };
  return { ...fake, store, resume, resumeWithoutQueued };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bot lock after a Redis outage", () => {
  it("frees a SET that a paused Redis runs late, once Redis answers, not after the TTL", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const redis = pausedRedis();
    const { acquireBotLock } = createRateLimiter(redis.store);

    await expect(acquireBotLock(nova)).rejects.toThrow(RedisUnavailableError);
    await vi.advanceTimersByTimeAsync(5 * releaseRetryMilliseconds);
    expect(redis.entries.has(lockKey)).toBe(false);

    await redis.resume();
    expect(redis.entries.has(lockKey)).toBe(true);
    await vi.advanceTimersByTimeAsync(releaseRetryMilliseconds);

    expect(redis.entries.has(lockKey)).toBe(false);
    expect(info.mock.calls.map((call) => String(call[0])).join("")).toContain(
      "Bot lock from a failed acquire was freed",
    );
    const lock = await acquireBotLock(nova);
    await lock.release();
  });

  it("never frees a holder that took the key after the outage", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const redis = pausedRedis();
    const { acquireBotLock } = createRateLimiter(redis.store);

    await expect(acquireBotLock(nova)).rejects.toThrow(RedisUnavailableError);
    await redis.resumeWithoutQueued();
    await redis.store.setIfAbsent(lockKey, "someone-else", 1000);
    await vi.advanceTimersByTimeAsync(releaseRetryMilliseconds);
    expect(redis.entries.get(lockKey)?.value).toBe("someone-else");
  });

  it("gives up after the TTL's worth of attempts while Redis stays down, and logs once", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const redis = pausedRedis();
    const deletes = vi.spyOn(redis.store, "deleteIfEquals");
    const { acquireBotLock } = createRateLimiter(redis.store);

    await expect(acquireBotLock(nova)).rejects.toThrow(RedisUnavailableError);
    await vi.advanceTimersByTimeAsync(3 * botLockTtlMilliseconds);

    expect(deletes).toHaveBeenCalledTimes(releaseMaxAttempts);
    const gaveUp = warn.mock.calls
      .map((call) => String(call[0]))
      .filter((line) => line.includes("Bot lock cleanup gave up"));
    expect(gaveUp).toHaveLength(1);
    expect(gaveUp[0]).toContain('"botId":"bot_1"');
    expect(gaveUp[0]).not.toContain("redis://");
  });
});
