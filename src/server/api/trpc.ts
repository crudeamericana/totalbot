import { initTRPC } from "@trpc/server";
import superjson from "superjson";

import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { BotstackError, toTRPCError, UnauthorizedError } from "~/server/errors";

/**
 * The context every procedure gets: the database and the caller's session.
 * The API handler and the RSC caller each wrap this with their own headers.
 */
export const createTRPCContext = async (opts: { headers: Headers }) => {
  const session = await auth.api.getSession({
    headers: opts.headers,
  });
  return {
    db,
    session,
    ...opts,
  };
};

export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;

// The message is always vetted copy (a userMessage or its code's generic sentence); stacks and raw causes stay here.
const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const safe = toTRPCError(error);
    return {
      ...shape,
      message: safe.message,
      data: {
        code: shape.data.code,
        httpStatus: shape.data.httpStatus,
        path: shape.data.path,
        userMessage: safe.message,
        action:
          safe.cause instanceof BotstackError ? safe.cause.action : undefined,
      },
    };
  },
});

/** Builds a server-side caller (https://trpc.io/docs/server/server-side-calls). */
export const createCallerFactory = t.createCallerFactory;

/** Creates a router or sub-router (https://trpc.io/docs/router). */
export const createTRPCRouter = t.router;

// A random delay in development surfaces request waterfalls that production latency would cause.
const timingMiddleware = t.middleware(async ({ next }) => {
  if (t._config.isDev) {
    const waitMs = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return next();
});

// tRPC wraps a thrown domain error as INTERNAL_SERVER_ERROR; this restores its own code (and HTTP status).
const domainErrorMiddleware = t.middleware(async ({ next }) => {
  const result = await next();
  if (result.ok || !(result.error.cause instanceof BotstackError)) {
    return result;
  }
  throw toTRPCError(result.error.cause);
});

/** A procedure anyone may call; `ctx.session` is set when the caller is signed in. */
export const publicProcedure = t.procedure
  .use(timingMiddleware)
  .use(domainErrorMiddleware);

/** A procedure for signed-in callers only: `ctx.session.user` is never null. */
export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.session?.user) {
    throw new UnauthorizedError();
  }
  return next({
    ctx: {
      session: { ...ctx.session, user: ctx.session.user },
    },
  });
});
