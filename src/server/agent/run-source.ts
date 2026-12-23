import type { IncomingTriggerPayload } from "@composio/core";
import type { ChannelId } from "~/generated/prisma/enums";

/** The trigger webhook's parsed payload. */
export type ComposioTriggerEvent = IncomingTriggerPayload;

/** What started a turn. A chat turn's `threadId` is the app's `Thread.id` the messages belong to. */
export type RunSource =
  | { kind: "chat"; threadId: string; channel: ChannelId | "web" }
  | { kind: "routine"; routineId: string }
  | { kind: "trigger"; subscriptionId: string };
