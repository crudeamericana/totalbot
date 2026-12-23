import { createTRPCClient, httpLink, TRPCClientError } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { createRateLimiter } from "~/server/clients/rate-limit";
import { createRedisStoreForUrl } from "~/server/clients/redis";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { createTestContext } from "~/server/testing/test-context";
import { createTestDb } from "~/server/testing/test-db";

const nova = { id: "bot_1", name: "Nova" };
const fake = createFakeRedis({ now: Date.parse("2026-12-13T10:00:00Z") });
const limiter = createRateLimiter(fake.store, () => fake.clock.now);
const down = createRateLimiter(
  createRedisStoreForUrl("redis://127.0.0.1:1", 200),
);

// Stand-ins for the procedures and turns that charge limits and take the lock.
const testRouter = createTRPCRouter({
  chargeModelStep: protectedProcedure.mutation(({ ctx }) =>
    limiter.enforceRateLimit("model-step", ctx.session.user.id),
  ),
  turnWhileBusy: publicProcedure.mutation(async () => {
    const lock = await limiter.acquireBotLock(nova);
    try {
      await limiter.acquireBotLock(nova);
    } finally {
      await lock.release();
    }
  }),
  turnWithoutRedis: publicProcedure.mutation(async () => {
    await down.acquireBotLock(nova);
  }),
});

const testDatabase = await createTestDb();

afterAll(async () => {
  await testDatabase.close();
});

afterEach(() => vi.restoreAllMocks());

// The browser's tRPC client over the real HTTP handler, so the error is what `useShowFailure` reads.
const client = createTRPCClient<typeof testRouter>({
  links: [
    httpLink({
      url: "http://localhost/api/trpc",
      transformer: superjson,
      fetch: (input, init) =>
        fetchRequestHandler({
          endpoint: "/api/trpc",
          req: new Request(input, init),
          router: testRouter,
          createContext: () =>
            createTestContext({ db: testDatabase.db, userId: "owner_1" }),
        }),
    }),
  ],
});

const failureOf = async (call: () => Promise<void>) => {
  const error = await call().then(
    () => undefined,
    (caught: Error) => caught,
  );
  if (!(error instanceof TRPCClientError))
    throw new Error("expected a failure");
  return error.data;
};

describe("limit and lock errors reach the client with their copy", () => {
  it("a hit rate limit is 429 with when to try again", async () => {
    await Promise.all(
      Array.from({ length: 200 }, () =>
        limiter.enforceRateLimit("model-step", "owner_1"),
      ),
    );
    fake.clock.now += 20 * 60 * 1000;

    expect(
      await failureOf(() => client.chargeModelStep.mutate()),
    ).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      httpStatus: 429,
      userMessage:
        "You've hit the limit for now. Try again in about 40 minutes.",
    });
  });

  it("a busy bot is 409 and names the bot", async () => {
    expect(await failureOf(() => client.turnWhileBusy.mutate())).toMatchObject({
      code: "CONFLICT",
      httpStatus: 409,
      userMessage: "Nova is still working on your last message.",
    });
  });

  it("a Redis outage refuses the turn with 503 and says to try again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    expect(
      await failureOf(() => client.turnWithoutRedis.mutate()),
    ).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      httpStatus: 503,
      userMessage: "This bot can't reply right now. Try again in a minute.",
    });
  });
});
