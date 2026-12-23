import "server-only";
import { BotstackError } from "~/server/errors";

export class TriggerRunningError extends BotstackError {
  readonly _tag = "TriggerRunningError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage = "This trigger is running. Try again when it finishes.";

  constructor() {
    super("trigger is running");
  }
}

export class TriggerSwitchFailedError extends BotstackError {
  readonly _tag = "TriggerSwitchFailedError";
  readonly userMessage: string;

  constructor(name: string) {
    super(`trigger ${name} could not be switched`);
    this.userMessage = `Couldn't switch ${name}. Try again.`;
  }
}

export class TriggerDeleteFailedError extends BotstackError {
  readonly _tag = "TriggerDeleteFailedError";
  readonly userMessage: string;

  constructor(name: string) {
    super(`trigger ${name} could not be deleted`);
    this.userMessage = `Couldn't delete ${name}. Try again.`;
  }
}

export class SlackTriggerReservedError extends BotstackError {
  readonly _tag = "SlackTriggerReservedError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage = "Slack messages already reach your main bot.";

  constructor() {
    super("slack triggers are reserved for the main bot");
  }
}

export class TriggerTakenError extends BotstackError {
  readonly _tag = "TriggerTakenError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage: string;

  constructor(holder: string) {
    super(`trigger already held by ${holder}`);
    this.userMessage = `That event already wakes ${holder}.`;
  }
}

export class ToolkitNotConnectedError extends BotstackError {
  readonly _tag = "ToolkitNotConnectedError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(appName: string, toolkit: string) {
    super(`toolkit ${toolkit} is not connected`, {
      action: { kind: "link", label: "Open Apps", href: "/connections" },
    });
    this.userMessage = `Connect ${appName} first.`;
  }
}

export class TriggerTypeNotFoundError extends BotstackError {
  readonly _tag = "TriggerTypeNotFoundError";
  readonly trpcCode = "NOT_FOUND";
  readonly userMessage =
    "I couldn't find that event. Use find_triggers to see what the app offers.";

  constructor() {
    super("trigger type not found");
  }
}

export class TriggerConfigMissingError extends BotstackError {
  readonly _tag = "TriggerConfigMissingError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(name: string, fields: string[]) {
    super(`trigger ${name} is missing config fields`);
    this.userMessage = `${name} needs: ${fields.join(", ")}.`;
  }
}

export class TriggerConfigRejectedError extends BotstackError {
  readonly _tag = "TriggerConfigRejectedError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(name: string) {
    super(`composio rejected the config for ${name}`);
    this.userMessage = `Composio didn't accept those settings for ${name}. Check them with find_triggers and try again.`;
  }
}

export class TriggerRetryError extends BotstackError {
  readonly _tag = "TriggerRetryError";
  readonly userMessage = "This event will try again in a minute.";

  constructor() {
    super("trigger event must be redelivered");
  }
}
