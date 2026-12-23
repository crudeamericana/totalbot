import "server-only";
import { after } from "next/server";
import { createClient } from "redis";
import {
  createResumableStreamContext,
  type ResumableStreamContext,
} from "resumable-stream/generic";
import { env } from "~/env";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

/** The two resumable-stream calls web chat makes, so tests can swap in a fake. */
export type ResumableStreams = Pick<
  ResumableStreamContext,
  "createNewResumableStream" | "resumeExistingStream"
>;

const defaultConnectTimeoutMilliseconds = 2000;

/**
 * Web chat streams teed into Redis, so a reload can pick a reply up mid-stream. Connects on first use within the
 * connect timeout, never reconnects on its own (a down or hung Redis fails the call fast), and starts over on the
 * next call once a socket ends.
 */
export const createResumableStreams = (
  url: string,
  connectTimeoutMilliseconds: number = defaultConnectTimeoutMilliseconds,
): ResumableStreams => {
  const state: { context?: Promise<ResumableStreamContext> } = {};
  const connect = async (onEnd: () => void) => {
    const publisher = createClient({
      url,
      socket: {
        connectTimeout: connectTimeoutMilliseconds,
        reconnectStrategy: false,
      },
      disableOfflineQueue: true,
    });
    // Pub/sub needs its own connection: a subscribed client can run no other command.
    const subscriber = publisher.duplicate();
    const clients = [publisher, subscriber];
    const closeAll = () => {
      onEnd();
      clients.forEach((client) => client.isOpen && client.destroy());
    };
    for (const client of clients) {
      client.on("error", (error: Error) =>
        log.warn("Resumable stream Redis connection failed", {
          errorCode: errorCode(error),
        }),
      );
      client.on("end", closeAll);
    }
    const connects = Promise.all(clients.map((client) => client.connect()));
    const deadline: { timer?: ReturnType<typeof setTimeout> } = {};
    // node-redis' connectTimeout covers only the socket; a paused Redis accepts it and never answers the handshake.
    await Promise.race([
      connects,
      new Promise<never>((_resolve, reject) => {
        deadline.timer = setTimeout(
          () => reject(new Error("redis connect timed out")),
          connectTimeoutMilliseconds,
        );
      }),
    ])
      .catch((error: unknown) => {
        closeAll();
        // A connect that lands after the deadline is closed too, so it never lingers unused.
        void connects.then(closeAll, () => undefined);
        throw error;
      })
      .finally(() => clearTimeout(deadline.timer));
    return createResumableStreamContext({
      keyPrefix: "botstack:stream",
      // `after` keeps the Redis writer alive once the response has gone.
      waitUntil: (promise) => after(() => promise),
      publisher,
      subscriber,
    });
  };
  const context = () => {
    if (state.context !== undefined) return state.context;
    const forget = () => {
      if (state.context === pending) state.context = undefined;
    };
    const pending = connect(forget).catch((error: unknown) => {
      forget();
      throw error;
    });
    state.context = pending;
    return pending;
  };
  return {
    createNewResumableStream: async (streamId, makeStream, skipCharacters) =>
      (await context()).createNewResumableStream(
        streamId,
        makeStream,
        skipCharacters,
      ),
    resumeExistingStream: async (streamId, skipCharacters) =>
      (await context()).resumeExistingStream(streamId, skipCharacters),
  };
};

declare global {
  // Survives dev hot reloads, so each reload does not open two new connections.
  var botstackResumableStreams: ResumableStreams | undefined;
}

globalThis.botstackResumableStreams ??= createResumableStreams(env.REDIS_URL);

export const resumableStreams = globalThis.botstackResumableStreams;
