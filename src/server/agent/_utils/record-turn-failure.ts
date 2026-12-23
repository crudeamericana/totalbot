import "server-only";
import type { ChannelId, RunSource } from "~/generated/prisma/enums";
import type { PrismaClient } from "~/generated/prisma/client";
import { finishTurn } from "~/server/agent/_utils/finish-turn";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import { log } from "~/server/clients/log";

/**
 * Records a turn that failed before its stream: a failed Run, plus a note in the thread once one is known.
 * Best effort, so a database failure here never hides the error the caller is about to rethrow.
 */
export const recordTurnFailure = async (
  db: PrismaClient,
  turn: {
    runFields: { botId: string; source: RunSource; sourceId: string | null };
    runId?: string;
    threadId?: string;
    channel: ChannelId | null;
    error: unknown;
  },
) => {
  const message = userMessageOf(turn.error);
  const failed = {
    status: "failed" as const,
    error: message,
    finishedAt: new Date(),
  };
  try {
    if (turn.runId === undefined)
      await db.run.create({ data: { ...turn.runFields, ...failed } });
    else if (turn.threadId === undefined)
      await db.run.update({ where: { id: turn.runId }, data: failed });
    else
      await finishTurn(db, {
        runId: turn.runId,
        threadId: turn.threadId,
        channel: turn.channel,
        botId: turn.runFields.botId,
        responseMessage: { id: turn.runId, role: "assistant", parts: [] },
        failureMessage: message,
      });
  } catch (saveError) {
    log.error("Recording a failed turn failed", {
      botId: turn.runFields.botId,
      runId: turn.runId,
      errorName:
        saveError instanceof Error ? saveError.name : "NonErrorFailure",
    });
  }
};
