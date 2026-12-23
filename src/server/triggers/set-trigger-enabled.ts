import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";
import { NotFoundError } from "~/server/errors";
import { TriggerSwitchFailedError } from "~/server/triggers/errors";

/**
 * Switches a trigger on or off in Composio first, then in the row, so a failure leaves both as they were.
 * A switch to the state it already has makes no Composio call.
 */
export const setTriggerEnabled = async (
  db: PrismaClient,
  input: {
    subscriptionId: string;
    ownerId: string;
    botId?: string;
    enabled: boolean;
  },
) => {
  const subscription = await db.triggerSubscription.findFirst({
    where: {
      id: input.subscriptionId,
      bot: { ownerId: input.ownerId, ...(input.botId && { id: input.botId }) },
    },
  });
  if (!subscription) throw new NotFoundError("trigger");
  if (subscription.enabled === input.enabled) return subscription;
  const triggers = composioClient().triggers;
  try {
    await (input.enabled
      ? triggers.enable(subscription.composioTriggerId)
      : triggers.disable(subscription.composioTriggerId));
  } catch {
    log.warn("Composio trigger switch failed", {
      operation: input.enabled ? "enable" : "disable",
    });
    throw new TriggerSwitchFailedError(subscription.name);
  }
  return db.triggerSubscription.update({
    where: { id: subscription.id },
    data: { enabled: input.enabled },
  });
};
