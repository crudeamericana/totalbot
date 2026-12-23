import "server-only";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";

/** Deletes a trigger that must not stay (it would answer twice), best effort: a failure is logged, not thrown. */
export const dropSlackTrigger = async (triggerId: string): Promise<void> => {
  await composioClient()
    .triggers.delete(triggerId)
    .catch(() => log.warn("Slack trigger left in Composio", { triggerId }));
};
