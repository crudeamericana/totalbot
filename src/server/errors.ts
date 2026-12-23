import "server-only";
import { TRPCError } from "@trpc/server";
import { redactSecrets } from "~/server/_utils/redact-secrets";
import { log } from "~/server/clients/log";

export type ErrorAction =
  | { kind: "link"; label: string; href: string }
  | { kind: "reconnect"; toolkit: string };

type TRPCErrorCode = TRPCError["code"];

/** @public Domain errors in other `errors.ts` files extend this, and say which tRPC code they map to. */
export abstract class BotstackError extends Error {
  abstract readonly _tag: string;
  abstract readonly userMessage: string;
  readonly trpcCode: TRPCErrorCode = "INTERNAL_SERVER_ERROR";
  readonly action?: ErrorAction;

  constructor(message: string, options: { action?: ErrorAction } = {}) {
    super(message);
    this.action = options.action;
  }
}

export class NotFoundError extends BotstackError {
  readonly _tag = "NotFoundError";
  readonly trpcCode = "NOT_FOUND";
  readonly userMessage: string;

  constructor(thing: string, options: { action?: ErrorAction } = {}) {
    super(`${thing} not found`, options);
    this.userMessage = `We couldn't find that ${thing}.`;
  }
}

export class ConflictError extends BotstackError {
  readonly _tag = "ConflictError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  constructor(userMessage: string, options: { action?: ErrorAction } = {}) {
    super(userMessage, options);
    this.userMessage = userMessage;
  }
}

export class UnauthorizedError extends BotstackError {
  readonly _tag = "UnauthorizedError";
  readonly trpcCode = "UNAUTHORIZED";
  readonly userMessage = "Sign in to continue.";

  constructor(options: { action?: ErrorAction } = {}) {
    super("not signed in", options);
  }
}

export class InvalidInputError extends BotstackError {
  readonly _tag = "InvalidInputError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage =
    "Some of that input isn't valid. Check it and try again.";

  constructor(options: { action?: ErrorAction } = {}) {
    super("invalid input", options);
  }
}

const minuteMilliseconds = 60 * 1000;

export class RateLimitedError extends BotstackError {
  readonly _tag = "RateLimitedError";
  readonly trpcCode = "TOO_MANY_REQUESTS";
  readonly userMessage: string;
  readonly retryAt: Date;

  // Relative copy, so it reads right in any timezone; `now` is the limiter's clock.
  constructor(
    retryAt: Date,
    options: { now?: Date; action?: ErrorAction } = {},
  ) {
    super(`rate limited until ${retryAt.toISOString()}`, options);
    this.retryAt = retryAt;
    const waitMilliseconds =
      retryAt.getTime() - (options.now ?? new Date()).getTime();
    const minutes = Math.round(waitMilliseconds / minuteMilliseconds);
    // Past 90 minutes a count of minutes is hard to read; it always rounds to 2 hours or more.
    const when =
      waitMilliseconds < minuteMilliseconds
        ? "in a moment"
        : minutes > 90
          ? `in about ${Math.round(minutes / 60)} hours`
          : `in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
    this.userMessage = `You've hit the limit for now. Try again ${when}.`;
  }
}

export class BotBusyError extends BotstackError {
  readonly _tag = "BotBusyError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  // acquireBotLock passes the bot's name; the nameless copy is for a caller that has only the bot's id.
  constructor(botName?: string, options: { action?: ErrorAction } = {}) {
    super(`${botName ?? "bot"} is busy`, options);
    this.userMessage =
      botName === undefined
        ? "This bot is still working on your last message. Try again in a moment."
        : `${botName} is still working on your last message.`;
  }
}

const unexpectedMessage =
  "Something on our side failed. Try again in a minute.";

// What a person sees for a failure that carries no userMessage of its own (tRPC's own errors included).
const genericMessages: Partial<Record<TRPCErrorCode, string>> = {
  NOT_FOUND: "We couldn't find that.",
  BAD_REQUEST: "Some of that input isn't valid. Check it and try again.",
  UNAUTHORIZED: "Sign in to continue.",
  FORBIDDEN: "You don't have access to that.",
  CONFLICT: "That changed in the meantime. Reload the page and try again.",
  TOO_MANY_REQUESTS: "You've hit the limit for now. Try again in a moment.",
  PARSE_ERROR: "That request couldn't be read. Reload the page and try again.",
};

const describeCause = (cause: Error | string) =>
  typeof cause === "string"
    ? { errorMessage: redactSecrets(cause) }
    : {
        errorName: cause.name,
        errorMessage: redactSecrets(cause.message),
        stack:
          cause.stack === undefined ? undefined : redactSecrets(cause.stack),
      };

/**
 * The client-safe TRPCError for any failure. A BotstackError keeps its own copy and code (and travels as
 * the cause, so the formatter can expose its action); anything else gets its code's generic sentence.
 */
export function toTRPCError(error: unknown): TRPCError {
  const cause = error instanceof TRPCError ? (error.cause ?? error) : error;
  if (cause instanceof BotstackError) {
    return new TRPCError({
      code: cause.trpcCode,
      message: cause.userMessage,
      cause,
    });
  }
  const code =
    error instanceof TRPCError ? error.code : "INTERNAL_SERVER_ERROR";
  const generic = genericMessages[code];
  if (generic !== undefined) return new TRPCError({ code, message: generic });
  log.error(
    "Unexpected error",
    describeCause(cause instanceof Error ? cause : String(cause)),
  );
  return new TRPCError({ code, message: unexpectedMessage });
}

export function toToolErrorResult(error: unknown): {
  ok: false;
  message: string;
  action?: ErrorAction;
} {
  if (error instanceof BotstackError) {
    return { ok: false, message: error.userMessage, action: error.action };
  }
  log.error(
    "Unexpected tool error",
    describeCause(error instanceof Error ? error : String(error)),
  );
  return { ok: false, message: unexpectedMessage };
}
