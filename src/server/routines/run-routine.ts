import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { AgentDeps } from "~/server/agent/agent-deps";
import { runQueuedTurn } from "~/server/agent/run-queued-turn";
import type { RedisStore } from "~/server/clients/redis";
import { routineUserMessage } from "~/server/routines/_utils/routine-user-message";
import { RoutineRetryError } from "~/server/routines/errors";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";

/**
 * Runs one fired routine once (see `runQueuedTurn`); a busy bot is retried until 10 minutes after the tick claimed it.
 */
export const runRoutine = async (
  message: RoutineFiredMessage,
  deps: {
    db: PrismaClient;
    store: RedisStore;
    agentDeps?: AgentDeps;
    now: Date;
  },
): Promise<"ran" | "skipped" | "duplicate"> => {
  const routine = await deps.db.routine.findUnique({
    where: { id: message.routineId },
    include: { bot: { select: { name: true } } },
  });
  if (routine === null || !routine.enabled) return "skipped";

  // Measured from the claim, not `dueAt`: the tick itself can arrive 15 minutes after `dueAt`.
  return runQueuedTurn(
    {
      key: `botstack:routine-run:${message.routineId}:${message.dueAt}`,
      botId: routine.botId,
      botName: routine.bot.name,
      source: { kind: "routine", routineId: routine.id },
      sourceId: routine.id,
      userMessage: routineUserMessage(routine),
      claimedAt: new Date(message.claimedAt),
      retryError: () => new RoutineRetryError(),
      skippedCopy: (botName) => `Skipped this run because ${botName} was busy.`,
    },
    deps,
  );
};
