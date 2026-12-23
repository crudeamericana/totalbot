import { describe, expect, it, vi } from "vitest";
import type { RedisConnection } from "~/server/clients/_utils/connect-redis";
import { createLazyRedisStore } from "~/server/clients/redis";
import { createFakeRedis } from "~/server/testing/fake-redis";

const setup = (options: { commandTimeoutMilliseconds?: number } = {}) => {
  const connections: {
    connection: RedisConnection;
    state: { ready: boolean };
    destroyed: () => number;
    end: () => void;
  }[] = [];
  const connect = vi.fn(async () => {
    const { store } = createFakeRedis();
    const state = { ready: true };
    const destroy = vi.fn();
    const listeners: (() => void)[] = [];
    const connection: RedisConnection = {
      ...store,
      isReady: () => state.ready,
      destroy,
      onEnd: (listener) => listeners.push(listener),
    };
    connections.push({
      connection,
      state,
      destroyed: () => destroy.mock.calls.length,
      end: () => listeners.forEach((listener) => listener()),
    });
    return connection;
  });
  return {
    connect,
    connections,
    store: createLazyRedisStore({ connect, ...options }),
  };
};

const firstOf = <T>(items: T[]) => {
  const [first] = items;
  if (first === undefined) throw new Error("expected a connection");
  return first;
};

describe("createLazyRedisStore", () => {
  it("connects once and reuses the connection", async () => {
    const { store, connect } = setup();
    await store.pTTL("a");
    await store.pTTL("b");
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("keeps the same connection after a server error reply", async () => {
    const { store, connect, connections } = setup();
    await store.pTTL("a");
    const first = firstOf(connections);
    vi.spyOn(first.connection, "pTTL").mockRejectedValueOnce(
      new Error("WRONGTYPE"),
    );
    await expect(store.pTTL("a")).rejects.toThrow("WRONGTYPE");
    await store.pTTL("a");
    expect(connect).toHaveBeenCalledTimes(1);
    expect(first.destroyed()).toBe(0);
  });

  it("replaces a dropped connection and destroys the old one", async () => {
    const { store, connect, connections } = setup();
    await store.pTTL("a");
    const first = firstOf(connections);
    first.state.ready = false;
    vi.spyOn(first.connection, "pTTL").mockRejectedValueOnce(
      new Error("closed"),
    );
    await expect(store.pTTL("a")).rejects.toThrow("closed");
    expect(first.destroyed()).toBe(1);
    await store.pTTL("a");
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("replaces the connection when the socket ends, and a stale end does not clear the new one", async () => {
    const { store, connect, connections } = setup();
    await store.pTTL("a");
    connections[0]?.end();
    await store.pTTL("a");
    expect(connect).toHaveBeenCalledTimes(2);
    connections[0]?.end();
    await store.pTTL("a");
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("fails fast and replaces a connection whose command hangs", async () => {
    const { store, connect, connections } = setup({
      commandTimeoutMilliseconds: 50,
    });
    await store.pTTL("a");
    const first = firstOf(connections);
    vi.spyOn(first.connection, "pTTL").mockReturnValueOnce(
      new Promise<number>(() => undefined),
    );
    await expect(store.pTTL("a")).rejects.toThrow("redis command timed out");
    expect(first.destroyed()).toBe(1);
    await store.pTTL("a");
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("fails fast when the connect itself hangs, and connects afresh next time", async () => {
    const working = setup();
    const hung = { destroy: vi.fn() };
    const connect = vi
      .fn<() => Promise<RedisConnection>>()
      .mockImplementationOnce(
        () =>
          new Promise<RedisConnection>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ...firstOf(working.connections).connection,
                  destroy: hung.destroy,
                }),
              100,
            ),
          ),
      )
      .mockImplementation(working.connect);
    await working.store.pTTL("warm");
    const store = createLazyRedisStore({
      connect,
      commandTimeoutMilliseconds: 50,
    });
    await expect(store.pTTL("a")).rejects.toThrow("redis command timed out");
    await expect(store.pTTL("a")).resolves.toBe(-2);
    expect(connect).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(hung.destroy).toHaveBeenCalledTimes(1));
  });

  it("retries the connect on the next call after a failed connect", async () => {
    const connect = vi
      .fn<() => Promise<RedisConnection>>()
      .mockRejectedValueOnce(new Error("refused"));
    const working = setup();
    connect.mockImplementation(working.connect);
    const store = createLazyRedisStore({ connect });
    await expect(store.pTTL("a")).rejects.toThrow("refused");
    await expect(store.pTTL("a")).resolves.toBe(-2);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});
