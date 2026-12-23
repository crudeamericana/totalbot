import "server-only";
import { createClient } from "redis";
import { z } from "zod";
import type { RedisStore } from "~/server/clients/redis";

/** A `RedisStore` over one live socket, plus what the lazy wrapper needs to replace it. */
export type RedisConnection = RedisStore & {
  isReady(): boolean;
  destroy(): void;
  onEnd(listener: () => void): void;
};

const deleteIfEqualsScript =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

const expireIfEqualsScript =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end';

// Sets the expiry only when the key has none, like `PEXPIRE NX`, which Redis before 7 rejects.
const incrementWithExpiryScript =
  'local count = redis.call("incr", KEYS[1]) if redis.call("pttl", KEYS[1]) < 0 then redis.call("pexpire", KEYS[1], ARGV[1]) end return count';

export const connectRedis = async (
  url: string,
  connectTimeoutMilliseconds: number,
): Promise<RedisConnection> => {
  const client = createClient({
    url,
    socket: {
      connectTimeout: connectTimeoutMilliseconds,
      reconnectStrategy: false,
    },
    disableOfflineQueue: true,
  });
  // node-redis throws on an unhandled "error" event; callers see failures as rejected commands.
  client.on("error", () => undefined);
  try {
    await client.connect();
  } catch (error) {
    client.destroy();
    throw error;
  }
  return {
    isReady: () => client.isReady,
    destroy: () => client.destroy(),
    onEnd: (listener) => client.on("end", listener),
    incrementWithExpiry: async (key, windowMilliseconds) => {
      const reply = await client.eval(incrementWithExpiryScript, {
        keys: [key],
        arguments: [String(windowMilliseconds)],
      });
      return z.number().parse(reply);
    },
    pExpire: (key, milliseconds) => client.pExpire(key, milliseconds),
    pTTL: (key) => client.pTTL(key),
    setIfAbsent: async (key, value, expiresInMilliseconds) => {
      const reply = await client.set(key, value, {
        expiration: { type: "PX", value: expiresInMilliseconds },
        condition: "NX",
      });
      return reply !== null;
    },
    deleteIfEquals: async (key, value) => {
      const reply = await client.eval(deleteIfEqualsScript, {
        keys: [key],
        arguments: [value],
      });
      return z.number().parse(reply) === 1;
    },
    expireIfEquals: async (key, value, expiresInMilliseconds) => {
      const reply = await client.eval(expireIfEqualsScript, {
        keys: [key],
        arguments: [value, String(expiresInMilliseconds)],
      });
      return z.number().parse(reply) === 1;
    },
    get: (key) => client.get(key),
    setWithExpiry: async (key, value, expiresInMilliseconds) => {
      await client.set(key, value, {
        expiration: { type: "PX", value: expiresInMilliseconds },
      });
    },
    delete: async (key) => {
      await client.del(key);
    },
    ping: async () => {
      await client.ping();
    },
  };
};
