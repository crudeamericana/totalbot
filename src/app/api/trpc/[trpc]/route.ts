import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { NextRequest } from "next/server";

import { BotstackError } from "~/server/errors";
import { log } from "~/server/clients/log";
import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";

const createContext = async (req: NextRequest) => {
  return createTRPCContext({
    headers: req.headers,
  });
};

const handler = (req: NextRequest) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContext(req),
    // Botstack errors carry our own message, never a service's text, so it is safe to log.
    onError: ({ path, error }) => {
      const cause = error.cause;
      log.error("tRPC call failed", {
        path: path ?? null,
        code: error.code,
        tag:
          cause instanceof BotstackError ? cause._tag : (cause?.name ?? null),
        detail: cause instanceof BotstackError ? cause.message : null,
      });
    },
  });

export { handler as GET, handler as POST };
