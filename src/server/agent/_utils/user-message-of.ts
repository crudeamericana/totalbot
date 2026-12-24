import "server-only";
import { APICallError } from "ai";
import { toTRPCError } from "~/server/errors";

/** The human sentence for any failure: a BotstackError's own, else a generic one (and the cause is logged). */
export const userMessageOf = (error: unknown) => {
  if (
    APICallError.isInstance(error) &&
    error.url === "https://openrouter.ai/api/v1/chat/completions"
  ) {
    return error.statusCode === 429 || error.statusCode === 402
      ? "Free AI reached its provider limit. Try again later. No paid model was used."
      : "Free AI is unavailable right now. No paid model was used.";
  }
  return toTRPCError(error).message;
};
