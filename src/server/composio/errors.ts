import "server-only";
import { maxAccountsPerApp } from "~/server/composio/session-config";
import { BotstackError } from "~/server/errors";

export class ComposioNotConfiguredError extends BotstackError {
  readonly _tag = "ComposioNotConfiguredError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage =
    "Apps are optional. Open Connect apps for setup instructions.";
  constructor() {
    super("apps provider not configured");
  }
}

export class ComposioUnavailableError extends BotstackError {
  readonly _tag = "ComposioUnavailableError";
  readonly trpcCode = "SERVICE_UNAVAILABLE";
  readonly userMessage = "Couldn't reach Composio. Try again in a minute.";

  constructor() {
    super("composio unavailable");
  }
}

export class AccountNotFoundError extends BotstackError {
  readonly _tag = "AccountNotFoundError";
  readonly trpcCode = "NOT_FOUND";
  readonly userMessage =
    "That account is already gone. Refresh to see your apps.";

  constructor() {
    super("connected account not found");
  }
}

export class TooManyAccountsError extends BotstackError {
  readonly _tag = "TooManyAccountsError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(appName: string) {
    super("too many accounts for one app");
    this.userMessage = `You can connect up to ${maxAccountsPerApp} ${appName} accounts. Remove one first.`;
  }
}

export class AppNeedsNoSignInError extends BotstackError {
  readonly _tag = "AppNeedsNoSignInError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(appName: string) {
    super("app needs no sign-in");
    this.userMessage = `${appName} needs no sign-in. Your bots can already use it.`;
  }
}

export class AliasTakenError extends BotstackError {
  readonly _tag = "AliasTakenError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  constructor(appName: string, alias: string) {
    super("account alias already taken");
    this.userMessage = `You already have a ${appName} account called ${alias}.`;
  }
}

export class CustomMcpRejectedError extends BotstackError {
  readonly _tag = "CustomMcpRejectedError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage =
    "Composio couldn't add that server. Check the URL is a remote MCP server over https.";

  constructor() {
    super("composio rejected the custom mcp server");
  }
}
