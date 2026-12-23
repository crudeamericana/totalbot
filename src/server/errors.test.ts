import { TRPCError } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import {
  BotBusyError,
  ConflictError,
  InvalidInputError,
  NotFoundError,
  RateLimitedError,
  UnauthorizedError,
  toToolErrorResult,
  toTRPCError,
} from "~/server/errors";

describe("toTRPCError", () => {
  it("maps NotFoundError to NOT_FOUND", () => {
    const result = toTRPCError(new NotFoundError("bot"));
    expect(result.code).toBe("NOT_FOUND");
    expect(result.message).toBe("We couldn't find that bot.");
  });

  it("maps ConflictError to CONFLICT with its own message", () => {
    const result = toTRPCError(
      new ConflictError("You already have a bot named Chef"),
    );
    expect(result.code).toBe("CONFLICT");
    expect(result.message).toBe("You already have a bot named Chef");
  });

  it("maps RateLimitedError to TOO_MANY_REQUESTS", () => {
    expect(toTRPCError(new RateLimitedError(new Date())).code).toBe(
      "TOO_MANY_REQUESTS",
    );
  });

  it("maps InvalidInputError to BAD_REQUEST", () => {
    const result = toTRPCError(new InvalidInputError());
    expect(result.code).toBe("BAD_REQUEST");
    expect(result.message).toBe(
      "Some of that input isn't valid. Check it and try again.",
    );
  });

  it("maps UnauthorizedError to UNAUTHORIZED", () => {
    const result = toTRPCError(new UnauthorizedError());
    expect(result.code).toBe("UNAUTHORIZED");
    expect(result.message).toBe("Sign in to continue.");
  });

  it("maps BotBusyError to CONFLICT", () => {
    const result = toTRPCError(new BotBusyError("Nova"));
    expect(result.code).toBe("CONFLICT");
    expect(result.message).toBe("Nova is still working on your last message.");
  });

  it("maps an unnamed BotBusyError to CONFLICT with generic copy", () => {
    const result = toTRPCError(new BotBusyError());
    expect(result.code).toBe("CONFLICT");
    expect(result.message).toBe(
      "This bot is still working on your last message. Try again in a moment.",
    );
  });

  it("keeps the action reachable through the cause", () => {
    const action = { kind: "reconnect", toolkit: "gmail" } as const;
    const result = toTRPCError(
      new ConflictError("Gmail needs to be reconnected", { action }),
    );
    expect(result.cause).toBeInstanceOf(ConflictError);
    if (result.cause instanceof ConflictError) {
      expect(result.cause.action).toEqual(action);
    }
  });

  it.each([
    ["NOT_FOUND", "We couldn't find that."],
    ["BAD_REQUEST", "Some of that input isn't valid. Check it and try again."],
    ["UNAUTHORIZED", "Sign in to continue."],
    ["FORBIDDEN", "You don't have access to that."],
    [
      "CONFLICT",
      "That changed in the meantime. Reload the page and try again.",
    ],
    [
      "TOO_MANY_REQUESTS",
      "You've hit the limit for now. Try again in a moment.",
    ],
    [
      "PARSE_ERROR",
      "That request couldn't be read. Reload the page and try again.",
    ],
  ] as const)(
    "replaces a bare TRPCError's own text with the %s sentence",
    (code, message) => {
      const result = toTRPCError(
        new TRPCError({ code, message: "No procedure found on path x" }),
      );
      expect(result.code).toBe(code);
      expect(result.message).toBe(message);
    },
  );

  it("gives any other bare TRPCError the generic sentence and logs it", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = toTRPCError(
      new TRPCError({ code: "BAD_GATEWAY", message: "upstream 10.0.0.4" }),
    );
    expect(result.code).toBe("BAD_GATEWAY");
    expect(result.message).toBe(
      "Something on our side failed. Try again in a minute.",
    );
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it("maps a TRPCError caused by a BotstackError to the cause's code and copy", () => {
    const result = toTRPCError(
      new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        cause: new NotFoundError("bot"),
      }),
    );
    expect(result.code).toBe("NOT_FOUND");
    expect(result.message).toBe("We couldn't find that bot.");
  });

  it.each([
    ["NotFoundError", new NotFoundError("bot"), "NOT_FOUND"],
    ["ConflictError", new ConflictError("x"), "CONFLICT"],
    ["UnauthorizedError", new UnauthorizedError(), "UNAUTHORIZED"],
    ["InvalidInputError", new InvalidInputError(), "BAD_REQUEST"],
    ["RateLimitedError", new RateLimitedError(new Date()), "TOO_MANY_REQUESTS"],
    ["BotBusyError", new BotBusyError(), "CONFLICT"],
  ] as const)(
    "%s states its own tRPC code instead of falling back to INTERNAL_SERVER_ERROR",
    (_name, error, code) => {
      expect(error.trpcCode).toBe(code);
      expect(toTRPCError(error).code).toBe(code);
      expect(toTRPCError(error).message).toBe(error.userMessage);
    },
  );

  it("every error class has its own _tag", () => {
    const errors = [
      new NotFoundError("bot"),
      new ConflictError("x"),
      new UnauthorizedError(),
      new InvalidInputError(),
      new RateLimitedError(new Date()),
      new BotBusyError(),
    ];
    const tags = errors.map((error) => error._tag);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags).toEqual(errors.map((error) => error.constructor.name));
  });

  it.each([
    [24 * 60 * 60 * 1000, "Try again in about 24 hours."],
    [(23 * 60 + 40) * 60 * 1000, "Try again in about 24 hours."],
    [91 * 60 * 1000, "Try again in about 2 hours."],
    [90 * 60 * 1000, "Try again in about 90 minutes."],
    [40 * 60 * 1000, "Try again in about 40 minutes."],
    [61 * 1000, "Try again in about 1 minute."],
    [59 * 1000, "Try again in a moment."],
    [0, "Try again in a moment."],
  ])("rate limit copy is relative: a %i ms wait reads %s", (wait, ending) => {
    const now = new Date(Date.UTC(2026, 11, 13, 15, 5));
    const result = toTRPCError(
      new RateLimitedError(new Date(now.getTime() + wait), { now }),
    );
    expect(result.message).toBe(`You've hit the limit for now. ${ending}`);
  });

  it("never leaks a raw error message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = toTRPCError(new Error("pg: connection refused at 10.0.0.3"));
    expect(result).toBeInstanceOf(TRPCError);
    expect(result.code).toBe("INTERNAL_SERVER_ERROR");
    expect(result.message).toBe(
      "Something on our side failed. Try again in a minute.",
    );
    expect(result.message).not.toContain("10.0.0.3");
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0]?.[0]).toContain("10.0.0.3");
    spy.mockRestore();
  });
});

describe("toToolErrorResult", () => {
  it("keeps the action", () => {
    const action = { kind: "reconnect", toolkit: "gmail" } as const;
    const result = toToolErrorResult(
      new ConflictError("Gmail needs to be reconnected", { action }),
    );
    expect(result).toEqual({
      ok: false,
      message: "Gmail needs to be reconnected",
      action,
    });
  });

  it("hides unexpected errors from the bot", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = toToolErrorResult(new Error("secret sk-123"));
    expect(result.message).toBe(
      "Something on our side failed. Try again in a minute.",
    );
    spy.mockRestore();
  });
});
