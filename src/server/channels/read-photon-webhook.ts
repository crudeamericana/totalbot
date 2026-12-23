import "server-only";
import { log } from "~/server/clients/log";
import { photonEvent } from "~/server/clients/photon/photon-event.schema";
import { verifyStandardWebhook } from "~/server/clients/webhooks/verify-standard-webhook";

const parseEvent = (rawBody: string) => {
  try {
    return photonEvent.safeParse(JSON.parse(rawBody)).data ?? null;
  } catch {
    return null;
  }
};

/** Verifies a Photon delivery and reads its event. A signed event that doesn't parse is `ignored`: Photon would not retry a 4xx usefully. */
export const readPhotonWebhook = (input: {
  secret: string;
  headers: Headers;
  rawBody: string;
  now: Date;
}) => {
  const webhookId = input.headers.get("webhook-id");
  if (webhookId === null || !verifyStandardWebhook(input)) {
    return { kind: "invalid" } as const;
  }
  const event = parseEvent(input.rawBody);
  if (event === null) {
    log.info("Photon webhook ignored: unreadable event", { webhookId });
    return { kind: "ignored" } as const;
  }
  return { kind: "event", webhookId, event } as const;
};
