import "server-only";
import { env } from "~/env";
import {
  connectRedis,
  type RedisConnection,
} from "~/server/clients/_utils/connect-redis";

/** The Redis commands Botstack uses, so tests can inject a fake. */
export type RedisStore = {
  /** INCR, then the window expiry if the key has none, atomically; returns the new count. */
  incrementWithExpiry(key: string, windowMilliseconds: number): Promise<number>;
  pExpire(key: string, milliseconds: number): Promise<number>;
  pTTL(key: string): Promise<number>;
  setIfAbsent(
    key: string,
    value: string,
    expiresInMilliseconds: number,
  ): Promise<boolean>;
  /** Deletes `key` only while it still holds `value`; returns whether it did. */
  deleteIfEquals(key: string, value: string): Promise<boolean>;
  /** Resets `key`'s expiry only while it still holds `value`; returns whether it did. */
  expireIfEquals(
    key: string,
    value: string,
    expiresInMilliseconds: number,
  ): Promise<boolean>;
  get(key: string): Promise<string | null>;
  setWithExpiry(
    key: string,
    value: string,
    expiresInMilliseconds: number,
  ): Promise<void>;
  delete(key: string): Promise<void>;
  ping(): Promise<void>;
};

const defaultConnectTimeoutMilliseconds = 2000;
const defaultCommandTimeoutMilliseconds = 2000;

/**
 * A store that connects on first use. It replaces the connection only when it is unusable
 * (dropped or hung), never after a server error reply, and destroys the one it replaces.
 */
export const createLazyRedisStore = (options: {
  connect: () => Promise<RedisConnection>;
  commandTimeoutMilliseconds?: number;
}): RedisStore => {
  const state: { pending?: Promise<RedisConnection> } = {};
  const commandTimeout =
    options.commandTimeoutMilliseconds ?? defaultCommandTimeoutMilliseconds;

  const open = () => {
    const pending = options.connect().then((connection) => {
      connection.onEnd(() => {
        if (state.pending === pending) state.pending = undefined;
      });
      return connection;
    });
    pending.catch(() => {
      if (state.pending === pending) state.pending = undefined;
    });
    state.pending = pending;
    return pending;
  };

  const withConnection = async <T>(
    run: (connection: RedisConnection) => Promise<T>,
  ) => {
    const pending = state.pending ?? open();
    const attempt: {
      timedOut: boolean;
      connection?: RedisConnection;
      timer?: ReturnType<typeof setTimeout>;
    } = { timedOut: false };
    // The deadline covers the connect too: a paused server accepts the socket and never answers its handshake.
    const deadline = new Promise<never>((_resolve, reject) => {
      attempt.timer = setTimeout(() => {
        attempt.timedOut = true;
        reject(new Error("redis command timed out"));
      }, commandTimeout);
    });
    try {
      return await Promise.race([
        pending.then((connection) => {
          attempt.connection = connection;
          return run(connection);
        }),
        deadline,
      ]);
    } catch (error) {
      // A server error reply leaves a healthy socket alone; only a dead or hung one is replaced.
      if (attempt.timedOut || !attempt.connection?.isReady()) {
        if (state.pending === pending) state.pending = undefined;
        // A connect still in flight is destroyed once it lands, so it never lingers unused.
        void pending.then(
          (connection) => connection.destroy(),
          () => undefined,
        );
      }
      throw error;
    } finally {
      clearTimeout(attempt.timer);
    }
  };

  return {
    incrementWithExpiry: (key, windowMilliseconds) =>
      withConnection((connection) =>
        connection.incrementWithExpiry(key, windowMilliseconds),
      ),
    pExpire: (key, milliseconds) =>
      withConnection((connection) => connection.pExpire(key, milliseconds)),
    pTTL: (key) => withConnection((connection) => connection.pTTL(key)),
    setIfAbsent: (key, value, expiresInMilliseconds) =>
      withConnection((connection) =>
        connection.setIfAbsent(key, value, expiresInMilliseconds),
      ),
    deleteIfEquals: (key, value) =>
      withConnection((connection) => connection.deleteIfEquals(key, value)),
    expireIfEquals: (key, value, expiresInMilliseconds) =>
      withConnection((connection) =>
        connection.expireIfEquals(key, value, expiresInMilliseconds),
      ),
    get: (key) => withConnection((connection) => connection.get(key)),
    setWithExpiry: (key, value, expiresInMilliseconds) =>
      withConnection((connection) =>
        connection.setWithExpiry(key, value, expiresInMilliseconds),
      ),
    delete: (key) => withConnection((connection) => connection.delete(key)),
    ping: () => withConnection((connection) => connection.ping()),
  };
};

/** A store for a Redis URL; failures to connect surface as rejected commands. */
export const createRedisStoreForUrl = (
  url: string,
  connectTimeoutMilliseconds: number = defaultConnectTimeoutMilliseconds,
) =>
  createLazyRedisStore({
    connect: () => connectRedis(url, connectTimeoutMilliseconds),
  });

declare global {
  // Survives dev hot reloads, so each reload does not open a new connection.
  var botstackRedis: RedisStore | undefined;
}

globalThis.botstackRedis ??= createRedisStoreForUrl(env.REDIS_URL);

export const redis = globalThis.botstackRedis;
