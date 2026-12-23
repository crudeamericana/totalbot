import { env } from "~/env";
import { readComposioWebhook } from "~/server/channels/read-composio-webhook";
import { log } from "~/server/clients/log";
import { receiveComposioEvent } from "~/server/triggers/composio-events-entry";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export async function POST(request: Request) {
  const secret = env.COMPOSIO_WEBHOOK_SECRET;
  if (secret === undefined) {
    log.warn(
      "Composio webhook received, but COMPOSIO_WEBHOOK_SECRET is not set",
    );
    return new Response("Webhook secret is not configured", { status: 503 });
  }
  const reading = await readComposioWebhook({
    secret,
    headers: request.headers,
    rawBody: await request.text(),
  });
  if (reading.kind === "invalid") {
    return new Response("Invalid signature", { status: 401 });
  }
  if (reading.kind === "event") {
    await receiveComposioEvent({
      event: reading.event,
      webhookId: reading.webhookId,
    });
  }
  return Response.json({ ok: true });
}
