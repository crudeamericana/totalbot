import "server-only";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { receiveWebhook } from "~/server/channels/receive-webhook";
import { defaultReceiveWebhookDeps } from "~/server/channels/receive-webhook-deps";
import { db } from "~/server/db";
import { dispatchComposioEvent } from "~/server/triggers/dispatch-composio-event";
import { sendTriggerFired } from "~/server/triggers/send-trigger-fired";

export const receiveComposioEvent = (input: {
  event: ComposioTriggerEvent;
  webhookId: string;
}) =>
  dispatchComposioEvent(input, {
    db,
    sendTriggerFired,
    receiveWebhook: (webhook) =>
      receiveWebhook(webhook, defaultReceiveWebhookDeps()),
    now: () => new Date(),
  });
