import "server-only";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { toTRPCError } from "~/server/errors";

/** A failed chat request as its status and the error's userMessage in plain text, which `useChat` shows as is. */
export const webChatErrorResponse = (error: unknown) => {
  const trpcError = toTRPCError(error);
  return new Response(trpcError.message, {
    status: getHTTPStatusCodeFromError(trpcError),
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
};
