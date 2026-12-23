import { env } from "~/env";
import { readPhotonWebhook } from "~/server/channels/read-photon-webhook";
import { receiveWebhook } from "~/server/channels/receive-webhook";
import { defaultReceiveWebhookDeps } from "~/server/channels/receive-webhook-deps";
import { log } from "~/server/clients/log";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export async function POST(request: Request) {
  const secret = env.PHOTON_WEBHOOK_SECRET;
  if (secret === undefined) {
    log.warn("Photon webhook received, but PHOTON_WEBHOOK_SECRET is not set");
    return new Response("Webhook secret is not configured", { status: 503 });
  }
  const reading = readPhotonWebhook({
    secret,
    headers: request.headers,
    rawBody: await request.text(),
    now: new Date(),
  });
  if (reading.kind === "invalid") {
    return new Response("Invalid signature", { status: 401 });
  }
  if (reading.kind === "event") {
    await receiveWebhook(
      { source: "photon", event: reading.event, webhookId: reading.webhookId },
      defaultReceiveWebhookDeps(),
    );
  }
  return Response.json({ ok: true });
}
