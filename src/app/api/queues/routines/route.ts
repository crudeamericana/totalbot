import { handleCallback } from "@vercel/queue";
import { log } from "~/server/clients/log";
import { routineFiredMessage } from "~/server/routines/routine-fired.schema";
import { runFiredRoutine } from "~/server/routines/routines-entry";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export const POST = handleCallback(async (body) => {
  const parsed = routineFiredMessage.safeParse(body);
  if (!parsed.success) {
    // Acknowledged: a body that cannot parse would never parse on redelivery.
    log.error("Routine message ignored: malformed body");
    return;
  }
  await runFiredRoutine(parsed.data);
});
