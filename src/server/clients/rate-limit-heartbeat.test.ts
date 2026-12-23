import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "~/server/clients/rate-limit";
import {
  botLockRenewMilliseconds,
  botLockTtlMilliseconds,
  turnMaxDurationSeconds,
} from "~/server/clients/turn-limits";
import { BotBusyError } from "~/server/errors";
import { createFakeRedis } from "~/server/testing/fake-redis";

const setup = () => {
  const fake = createFakeRedis({ now: Date.parse("2026-12-13T10:00:00Z") });
  return { ...fake, ...createRateLimiter(fake.store, () => fake.clock.now) };
};

const nova = { id: "bot_1", name: "Nova" };

const warnings = () => vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bot lock heartbeat", () => {
  // Advances the fake Redis clock and the timers together, one renewal period at a time.
  const elapse = (clock: { now: number }, milliseconds: number) =>
    Array.from({
      length: Math.ceil(milliseconds / botLockRenewMilliseconds),
    }).reduce<Promise<void>>(
      (previous) =>
        previous.then(async () => {
          clock.now += botLockRenewMilliseconds;
          await vi.advanceTimersByTimeAsync(botLockRenewMilliseconds);
        }),
      Promise.resolve(),
    );

  it("keeps a live turn's lock past its TTL, then frees it at release", async () => {
    vi.useFakeTimers();
    const { acquireBotLock, clock, store } = setup();
    const lock = await acquireBotLock(nova);
    await elapse(clock, 3 * botLockTtlMilliseconds);
    await expect(acquireBotLock(nova)).rejects.toThrow(BotBusyError);
    await lock.release();
    const renew = vi.spyOn(store, "expireIfEquals");
    await elapse(clock, 2 * botLockTtlMilliseconds);
    expect(renew).not.toHaveBeenCalled();
    const again = await acquireBotLock(nova);
    await again.release();
  });

  it("a crashed turn's lock expires within the TTL", async () => {
    vi.useFakeTimers();
    const { acquireBotLock, clock } = setup();
    await acquireBotLock(nova);
    vi.clearAllTimers();
    clock.now += botLockTtlMilliseconds + 1;
    const again = await acquireBotLock(nova);
    await again.release();
  });

  it("stops renewing once a turn has outlived the route's maxDuration", async () => {
    vi.useFakeTimers();
    const { acquireBotLock, clock } = setup();
    const lock = await acquireBotLock(nova);
    await elapse(
      clock,
      turnMaxDurationSeconds * 1000 + botLockTtlMilliseconds + 1,
    );
    const again = await acquireBotLock(nova);
    await again.release();
    await lock.release();
  });

  it("never renews a lock another holder took, and logs a lost lock once", async () => {
    vi.useFakeTimers();
    const warn = warnings();
    const { acquireBotLock, clock, entries } = setup();
    await acquireBotLock(nova);
    entries.set("botstack:bot-lock:bot_1", {
      value: "someone-else",
      expiresAt: clock.now + 1000,
    });
    await elapse(clock, 3 * botLockRenewMilliseconds);
    expect(entries.has("botstack:bot-lock:bot_1")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('"botId":"bot_1"');
  });

  it("still logs a lost lock after a renewal failure was logged", async () => {
    vi.useFakeTimers();
    const warn = warnings();
    const { store, clock } = setup();
    const renewals = [
      () => Promise.reject(new Error("timeout")),
      () => Promise.resolve(false),
    ];
    const flaky = createRateLimiter({
      ...store,
      expireIfEquals: () =>
        (renewals.shift() ?? (() => Promise.resolve(false)))(),
    });
    await flaky.acquireBotLock(nova);
    await elapse(clock, 3 * botLockRenewMilliseconds);
    const messages = warn.mock.calls.map((call) => String(call[0]));
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain("Bot lock renewal failed");
    expect(messages[0]).toContain('"errorCode":"Error"');
    expect(messages[1]).toContain("Bot lock was lost before its turn ended");
  });

  it("logs a failing renewal once, not every beat", async () => {
    vi.useFakeTimers();
    const warn = warnings();
    const { store, clock } = setup();
    const failing = createRateLimiter({
      ...store,
      expireIfEquals: () => Promise.reject(new Error("redis://secret@host")),
    });
    const lock = await failing.acquireBotLock(nova);
    await elapse(clock, 2 * botLockRenewMilliseconds);
    await lock.release();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("secret");
  });
});
