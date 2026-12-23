import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { log } from "~/server/clients/log";
import { composioUserId } from "~/server/identity";
import { eventText } from "~/server/triggers/_utils/event-text";
import type { TriggerFiredMessage } from "~/server/triggers/trigger-fired.schema";

export type DispatchComposioEventDeps = {
  db: PrismaClient;
  sendTriggerFired: (message: TriggerFiredMessage) => Promise<void>;
  receiveWebhook: (input: {
    source: "composio";
    event: ComposioTriggerEvent;
    webhookId: string;
  }) => Promise<void>;
  now: () => Date;
};

/** A subscription's trigger id claims the event before any channel sees it; everything else goes to the channels. */
export const dispatchComposioEvent = async (
  input: { event: ComposioTriggerEvent; webhookId: string },
  deps: DispatchComposioEventDeps,
): Promise<"queued" | "dropped" | "channels"> => {
  const { event, webhookId } = input;
  const subscription = await deps.db.triggerSubscription.findUnique({
    where: { composioTriggerId: event.id },
    select: { id: true, enabled: true, bot: { select: { ownerId: true } } },
  });
  if (subscription === null) {
    await deps.receiveWebhook({ source: "composio", event, webhookId });
    return "channels";
  }
  const fields = {
    webhookId,
    subscriptionId: subscription.id,
    triggerSlug: event.triggerSlug,
  };
  if (composioUserId(subscription.bot.ownerId) !== event.userId) {
    log.warn("Trigger event dropped: its user is not the bot's owner", fields);
    return "dropped";
  }
  if (!subscription.enabled) {
    log.info("Trigger event dropped: the trigger is off", fields);
    return "dropped";
  }
  await deps.sendTriggerFired({
    subscriptionId: subscription.id,
    webhookId,
    receivedAt: deps.now().toISOString(),
    event: {
      triggerSlug: event.triggerSlug,
      toolkitSlug: event.toolkitSlug,
      payloadText: eventText(event.payload),
    },
  });
  log.info("Trigger event queued", fields);
  return "queued";
};
