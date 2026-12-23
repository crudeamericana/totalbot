import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelNames } from "~/server/channels/channel-names";
import { BotstackError } from "~/server/errors";

export class InvalidCronError extends BotstackError {
  readonly _tag = "InvalidCronError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage = "That schedule isn't a valid cron expression.";

  constructor() {
    super("invalid cron expression");
  }
}

export class RoutineTooFrequentError extends BotstackError {
  readonly _tag = "RoutineTooFrequentError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage = "Routines can run every 15 minutes at most.";

  constructor() {
    super("routine runs more often than every 15 minutes");
  }
}

export class InvalidTimeZoneError extends BotstackError {
  readonly _tag = "InvalidTimeZoneError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage =
    "That isn't a time zone I know. Use a name like America/Toronto.";

  constructor() {
    super("unknown time zone");
  }
}

export class RoutineRetryError extends BotstackError {
  readonly _tag = "RoutineRetryError";
  readonly trpcCode = "INTERNAL_SERVER_ERROR";
  readonly userMessage = "This routine will try again in a minute.";

  constructor() {
    super("routine run must be redelivered");
  }
}

export class ChannelNotLinkedError extends BotstackError {
  readonly _tag = "ChannelNotLinkedError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage: string;

  constructor(channel: ChannelId) {
    super(`channel ${channel} is not linked`);
    this.userMessage = `You haven't connected ${channelNames[channel]}. Connect it in Settings first.`;
  }
}

export class RoutineRunningError extends BotstackError {
  readonly _tag = "RoutineRunningError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage = "This routine is running. Try again when it finishes.";

  constructor() {
    super("routine is running");
  }
}
