import "server-only";
import { BotstackError } from "~/server/errors";

export class RedisUnavailableError extends BotstackError {
  readonly _tag = "RedisUnavailableError";
  readonly trpcCode = "SERVICE_UNAVAILABLE";
  readonly userMessage =
    "This bot can't reply right now. Try again in a minute.";

  constructor() {
    super("redis unavailable");
  }
}
