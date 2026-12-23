import "server-only";

/** The Redis key that marks a delivery as seen; `webhook-id` stays the same when a service retries. */
export const webhookDedupeKey = (
  source: "photon" | "composio",
  webhookId: string,
) => `botstack:webhook:${source}:${webhookId}`;
