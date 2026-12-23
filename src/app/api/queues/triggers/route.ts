import { handleCallback } from "@vercel/queue";
import { log } from "~/server/clients/log";
import { triggerFiredMessage } from "~/server/triggers/trigger-fired.schema";
import { runFiredTrigger } from "~/server/triggers/triggers-entry";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export const POST = handleCallback(async (body) => {
  const parsed = triggerFiredMessage.safeParse(body);
  if (!parsed.success) {
    // Acknowledged: a body that cannot parse would never parse on redelivery.
    log.error("Trigger message ignored: malformed body");
    return;
  }
  await runFiredTrigger(parsed.data);
});
