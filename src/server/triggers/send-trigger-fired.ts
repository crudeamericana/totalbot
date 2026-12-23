import "server-only";
import { send } from "@vercel/queue";
import type { TriggerFiredMessage } from "~/server/triggers/trigger-fired.schema";

const triggerEventsTopic = "trigger-events";

export const sendTriggerFired = async (
  message: TriggerFiredMessage,
): Promise<void> => {
  await send(triggerEventsTopic, message, {
    idempotencyKey: message.webhookId,
  });
};
