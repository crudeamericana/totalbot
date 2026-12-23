import { TRPCError } from "@trpc/server";
import { createTRPCClient, httpLink } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { afterAll, describe, expect, it, vi } from "vitest";
import superjson from "superjson";
import { z } from "zod";
import {
  createCallerFactory,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { BotBusyError, ConflictError } from "~/server/errors";
import { createTestContext } from "~/server/testing/test-context";
import { createTestDb } from "~/server/testing/test-db";

const flightDate = new Date("2026-12-13T09:30:00Z");

const testRouter = createTRPCRouter({
  flightDate: publicProcedure.query(() => flightDate),
  whoAmI: protectedProcedure.query(({ ctx }) => ctx.session.user.id),
  busy: publicProcedure.query(() => {
    throw new BotBusyError("Nova");
  }),
  reconnect: publicProcedure.query(() => {
    throw new ConflictError("Gmail needs to be reconnected.", {
      action: { kind: "reconnect", toolkit: "gmail" },
    });
  }),
  crash: publicProcedure.query(() => {
    throw new Error("connect ECONNREFUSED 10.0.0.7:5432 password=hunter2");
  }),
  bareTrpcError: publicProcedure.query(() => {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "redis at 10.0.0.9 password=hunter2",
    });
  }),
  validated: publicProcedure
    .input(z.object({ name: z.string() }))
    .query(({ input }) => input.name),
});

const errorBody = z.object({
  message: z.string(),
  code: z.number(),
  data: z.object({
    code: z.string(),
    httpStatus: z.number(),
    userMessage: z.string(),
    action: z
      .object({ kind: z.string(), toolkit: z.string().optional() })
      .optional(),
    stack: z.string().optional(),
  }),
});

// superjson wraps each payload as { json, meta }; meta restores values JSON drops, such as undefined.
const superjsonEnvelope = z.object({ error: z.json() });

const testDatabase = await createTestDb();

afterAll(async () => {
  await testDatabase.close();
});

const callOverHttp = async (
  procedure: string,
  createContext = () => createTestContext({ db: testDatabase.db }),
) => {
  const response = await fetchRequestHandler({
    endpoint: "/api/trpc",
    req: new Request(`http://localhost/api/trpc/${procedure}`),
    router: testRouter,
    createContext,
  });
  const envelope = superjsonEnvelope.parse(await response.json());
  return {
    status: response.status,
    error: errorBody.parse(superjson.parse(JSON.stringify(envelope.error))),
  };
};

const silenceServerLog = () =>
  vi.spyOn(console, "error").mockImplementation(() => undefined);

describe("protectedProcedure", () => {
  it('rejects anonymous callers with UNAUTHORIZED and "Sign in to continue."', async () => {
    const caller = createCallerFactory(testRouter)(
      createTestContext({ db: testDatabase.db }),
    );
    await expect(caller.whoAmI()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Sign in to continue.",
    });
    const { status, error } = await callOverHttp("whoAmI");
    expect(status).toBe(401);
    expect(error.data.code).toBe("UNAUTHORIZED");
    expect(error.data.userMessage).toBe("Sign in to continue.");
  });

  it("gives the procedure the signed-in user's id", async () => {
    const caller = createCallerFactory(testRouter)(
      createTestContext({ db: testDatabase.db, userId: "user-1" }),
    );
    await expect(caller.whoAmI()).resolves.toBe("user-1");
  });
});

describe("errorFormatter", () => {
  it("formats a BotstackError into data.userMessage with its own code", async () => {
    const { status, error } = await callOverHttp("busy");
    expect(status).toBe(409);
    expect(error.data.code).toBe("CONFLICT");
    expect(error.data.httpStatus).toBe(409);
    expect(error.data.userMessage).toBe(
      "Nova is still working on your last message.",
    );
    expect(error.message).toBe("Nova is still working on your last message.");
  });

  it("exposes the error action as data.action", async () => {
    const { error } = await callOverHttp("reconnect");
    expect(error.data.action).toEqual({ kind: "reconnect", toolkit: "gmail" });
  });

  it("hides the cause and the stack of an unexpected error", async () => {
    const logged = silenceServerLog();
    const { error } = await callOverHttp("crash");
    logged.mockRestore();
    expect(error.data.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.data.userMessage).toBe(
      "Something on our side failed. Try again in a minute.",
    );
    expect(error.data.stack).toBeUndefined();
    expect(JSON.stringify(error)).not.toMatch(/hunter2|ECONNREFUSED/);
  });

  it("hides an error thrown before any procedure runs", async () => {
    const logged = silenceServerLog();
    const response = await callOverHttp("busy", () => {
      throw new Error("db at 10.0.0.3 password=hunter2");
    });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect(JSON.stringify(response)).not.toMatch(/10\.0\.0\.3|hunter2/);
    expect(response.error.message).toBe(response.error.data.userMessage);
    expect(response.error.data.userMessage).toBe(
      "Something on our side failed. Try again in a minute.",
    );
  });

  it("hides the raw text of a bare TRPCError", async () => {
    const logged = silenceServerLog();
    const response = await callOverHttp("bareTrpcError");
    logged.mockRestore();
    expect(JSON.stringify(response)).not.toMatch(/10\.0\.0\.9|hunter2/);
    expect(response.error.message).toBe(
      "Something on our side failed. Try again in a minute.",
    );
  });

  it("never shows tRPC's own text for an unknown procedure", async () => {
    const { error } = await callOverHttp("noSuchProcedure");
    expect(error.data.code).toBe("NOT_FOUND");
    expect(JSON.stringify(error)).not.toContain("No procedure found");
    expect(error.message).toBe("We couldn't find that.");
    expect(error.data.userMessage).toBe("We couldn't find that.");
  });

  it("gives invalid input a readable userMessage", async () => {
    const { error } = await callOverHttp("validated");
    expect(error.message).toBe(error.data.userMessage);
    expect(error.message).not.toContain("invalid_type");
    expect(error.data.code).toBe("BAD_REQUEST");
    expect(error.data.userMessage).toBe(
      "Some of that input isn't valid. Check it and try again.",
    );
  });
});

describe("transformer", () => {
  it("round-trips a Date over HTTP as a Date", async () => {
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
              createContext: () => createTestContext({ db: testDatabase.db }),
            }),
        }),
      ],
    });
    const received = await client.flightDate.query();
    expect(received).toBeInstanceOf(Date);
    expect(received.toISOString()).toBe(flightDate.toISOString());
  });
});
