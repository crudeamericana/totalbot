import "server-only";
import { BotstackError, type ErrorAction } from "~/server/errors";

export class TurnStoppedError extends BotstackError {
  readonly _tag = "TurnStoppedError";
  readonly userMessage = "This reply was stopped before it finished.";

  constructor(options: { action?: ErrorAction } = {}) {
    super("turn stopped", options);
  }
}

export class DuplicateToolError extends BotstackError {
  readonly _tag = "DuplicateToolError";
  readonly userMessage =
    "This bot has two tools with the same name, so it can't run right now.";

  constructor(
    name: string,
    firstSource: string,
    secondSource: string,
    options: { action?: ErrorAction } = {},
  ) {
    super(
      `tool "${name}" comes from both ${firstSource} and ${secondSource}`,
      options,
    );
  }
}

export class BotNameTakenError extends BotstackError {
  readonly _tag = "BotNameTakenError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  constructor(botName: string, options: { action?: ErrorAction } = {}) {
    super("bot name taken", options);
    this.userMessage = `You already have a bot called ${botName}.`;
  }
}

export class BotNameInvalidError extends BotstackError {
  readonly _tag = "BotNameInvalidError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(reason: string, options: { action?: ErrorAction } = {}) {
    super("update_soul got a name botName refuses", options);
    this.userMessage = reason;
  }
}
