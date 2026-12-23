import "server-only";
import {
  ComposioWebhookPayloadError,
  ComposioWebhookSignatureVerificationError,
  ValidationError,
  WebhookVersions,
} from "@composio/core";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";

const triggerMessageEvent = "composio.trigger.message";

/** Verifies a Composio delivery with the SDK (its key is the raw secret, unlike Photon's) and keeps only trigger messages. */
export const readComposioWebhook = async (input: {
  secret: string;
  headers: Headers;
  rawBody: string;
}) => {
  const webhookId = input.headers.get("webhook-id");
  const timestamp = input.headers.get("webhook-timestamp");
  // With a numeric timestamp, the SDK's payload error can only mean a signed body it can't read.
  if (webhookId === null || timestamp === null || !/^\d+$/.test(timestamp)) {
    return { kind: "invalid" } as const;
  }
  try {
    const verified = await composioClient().triggers.verifyWebhook({
      id: webhookId,
      payload: input.rawBody,
      signature: input.headers.get("webhook-signature") ?? "",
      timestamp,
      secret: input.secret,
    });
    const raw = verified.rawPayload;
    // V1 and V2 bodies are trigger messages by shape; V3 names its event type.
    const eventType =
      verified.version === WebhookVersions.V3 && "type" in raw
        ? raw.type
        : triggerMessageEvent;
    if (eventType !== triggerMessageEvent) {
      log.info("Composio webhook ignored: not a trigger message", {
        webhookId,
        event: eventType,
      });
      return { kind: "ignored" } as const;
    }
    return { kind: "event", webhookId, event: verified.payload } as const;
  } catch (error) {
    if (error instanceof ComposioWebhookPayloadError) {
      log.info("Composio webhook ignored: unreadable event", { webhookId });
      return { kind: "ignored" } as const;
    }
    if (
      error instanceof ComposioWebhookSignatureVerificationError ||
      error instanceof ValidationError
    ) {
      return { kind: "invalid" } as const;
    }
    throw error;
  }
};
