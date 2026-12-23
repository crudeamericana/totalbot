import "server-only";
import type { RedisStore } from "~/server/clients/redis";

type Entry = { value: string; expiresAt: number | null };

/** An in-memory `RedisStore` with a controllable clock, for tests. */
export const createFakeRedis = (clock: { now: number } = { now: 0 }) => {
  const entries = new Map<string, Entry>();
  const live = (key: string) => {
    const entry = entries.get(key);
    if (entry?.expiresAt != null && entry.expiresAt <= clock.now) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  };
  const store: RedisStore = {
    incrementWithExpiry: async (key, windowMilliseconds) => {
      const entry = live(key);
      const next = Number(entry?.value ?? "0") + 1;
      // Like PEXPIRE NX: only a key without an expiry gets one.
      entries.set(key, {
        value: String(next),
        expiresAt: entry?.expiresAt ?? clock.now + windowMilliseconds,
      });
      return next;
    },
    pExpire: async (key, milliseconds) => {
      const entry = live(key);
      if (!entry) return 0;
      entry.expiresAt = clock.now + milliseconds;
      return 1;
    },
    pTTL: async (key) => {
      const entry = live(key);
      if (!entry) return -2;
      return entry.expiresAt === null ? -1 : entry.expiresAt - clock.now;
    },
    setIfAbsent: async (key, value, expiresInMilliseconds) => {
      if (live(key)) return false;
      entries.set(key, {
        value,
        expiresAt: clock.now + expiresInMilliseconds,
      });
      return true;
    },
    deleteIfEquals: async (key, value) => {
      if (live(key)?.value !== value) return false;
      entries.delete(key);
      return true;
    },
    expireIfEquals: async (key, value, expiresInMilliseconds) => {
      const entry = live(key);
      if (entry?.value !== value) return false;
      entry.expiresAt = clock.now + expiresInMilliseconds;
      return true;
    },
    get: async (key) => live(key)?.value ?? null,
    setWithExpiry: async (key, value, expiresInMilliseconds) => {
      entries.set(key, {
        value,
        expiresAt: clock.now + expiresInMilliseconds,
      });
    },
    delete: async (key) => {
      entries.delete(key);
    },
    ping: async () => undefined,
  };
  return { store, clock, entries };
};
