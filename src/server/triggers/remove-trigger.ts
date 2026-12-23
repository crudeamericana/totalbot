import "server-only";
import { z } from "zod";
import type { PrismaClient } from "~/generated/prisma/client";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";
import { NotFoundError } from "~/server/errors";
import {
  TriggerDeleteFailedError,
  TriggerRunningError,
} from "~/server/triggers/errors";

const notFoundStatusSchema = z.object({ status: z.literal(404) });

/**
 * Deletes a trigger in Composio, then the row and its Runs in one transaction, refusing while a Run is
 * running so `finishTurn` never updates a deleted Run. A Composio 404 counts as already deleted.
 */
export const removeTrigger = async (
  db: PrismaClient,
  input: {
    subscriptionId: string;
    ownerId: string;
    botId?: string;
    now: Date;
  },
): Promise<{ id: string }> => {
  const subscription = await db.triggerSubscription.findFirst({
    where: {
      id: input.subscriptionId,
      bot: { ownerId: input.ownerId, ...(input.botId && { id: input.botId }) },
    },
    select: { id: true, name: true, composioTriggerId: true },
  });
  if (!subscription) throw new NotFoundError("trigger");
  const runs = await db.run.findMany({
    where: { source: "trigger", sourceId: subscription.id, status: "running" },
    select: { status: true, startedAt: true },
  });
  if (runs.some((run) => effectiveRunStatus(run, input.now) === "running"))
    throw new TriggerRunningError();
  try {
    await composioClient().triggers.delete(subscription.composioTriggerId);
  } catch (error) {
    if (!notFoundStatusSchema.safeParse(error).success) {
      log.warn("Composio trigger delete failed", { operation: "delete" });
      throw new TriggerDeleteFailedError(subscription.name);
    }
  }
  await db.$transaction([
    db.run.deleteMany({
      where: { source: "trigger", sourceId: subscription.id },
    }),
    db.triggerSubscription.delete({ where: { id: subscription.id } }),
  ]);
  return { id: subscription.id };
};
