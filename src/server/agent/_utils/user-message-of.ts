import "server-only";
import { APICallError } from "ai";
import { toTRPCError } from "~/server/errors";

/** The human sentence for any failure: a BotstackError's own, else a generic one (and the cause is logged). */
export const userMessageOf = (error: unknown) => {
  if (
    APICallError.isInstance(error) &&
    [
      "https://openrouter.ai/api/v1/chat/completions",
      "https://api.groq.com/openai/v1/chat/completions",
    ].includes(error.url)
  ) {
    return error.statusCode === 429 || error.statusCode === 402
      ? "Free AI reached its provider limit. Start a new request to use another connected provider, or wait for reset. No paid fallback was used."
      : "Free AI is unavailable right now. No paid fallback was used.";
  }
  return toTRPCError(error).message;
};
