import "server-only";
import type { UIMessage } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { MessageMetadata } from "~/server/agent/message-metadata.schema";
import type { RunSource } from "~/server/agent/run-source";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { log } from "~/server/clients/log";
import type { RedisStore } from "~/server/clients/redis";
import { channelTurnDeadlineMilliseconds } from "~/server/clients/turn-limits";
import { BotBusyError } from "~/server/errors";

const duplicateGuardMilliseconds = 24 * 60 * 60 * 1000;
const busyRetryWindowMilliseconds = 10 * 60 * 1000;

/**
 * Runs one queued turn (a fired routine or trigger event) once: a Redis key makes a redelivered message a no-op,
 * and a busy bot is retried (the key is released and `retryError` asks Queues to redeliver) until 10 minutes after `claimedAt`.
 */
export const runQueuedTurn = async (
  turn: {
    key: string;
    botId: string;
    botName: string;
    source: Extract<RunSource, { kind: "routine" | "trigger" }>;
    sourceId: string;
    userMessage: UIMessage<MessageMetadata>;
    claimedAt: Date;
    retryError: () => Error;
    skippedCopy: (botName: string) => string;
  },
  deps: {
    db: PrismaClient;
    store: RedisStore;
    agentDeps?: AgentDeps;
    now: Date;
  },
): Promise<"ran" | "duplicate"> => {
  const { db, store, now } = deps;
  const { key, source, sourceId } = turn;
  const claimed = await store.setIfAbsent(key, "1", duplicateGuardMilliseconds);
  if (!claimed) return "duplicate";

  try {
    const started = await runBotTurn(
      {
        botId: turn.botId,
        messages: [turn.userMessage],
        source,
        abortSignal: AbortSignal.timeout(channelTurnDeadlineMilliseconds),
      },
      deps.agentDeps,
    );
    await started.finished;
    return "ran";
  } catch (error) {
    // `runBotTurn` has already recorded a failed Run for every failure except a busy bot.
    if (!(error instanceof BotBusyError)) {
      log.warn(`A ${source.kind} run could not start`, {
        sourceId,
        errorName: error instanceof Error ? error.name : "NonErrorFailure",
      });
      return "ran";
    }
    const late =
      now.getTime() - turn.claimedAt.getTime() > busyRetryWindowMilliseconds;
    if (!late) {
      await releaseKey(store, turn);
      throw turn.retryError();
    }
    // Without a Run the skip would vanish, so a failed write gives the key back for the redelivery.
    await db.run
      .create({
        data: {
          botId: turn.botId,
          source: source.kind,
          sourceId,
          status: "failed",
          error: turn.skippedCopy(turn.botName),
          finishedAt: now,
        },
      })
      .catch(async (writeError: unknown) => {
        await releaseKey(store, turn);
        throw writeError;
      });
    return "ran";
  }
};

// A failed delete is logged, never silent: the redelivery would otherwise be taken for a duplicate.
const releaseKey = (
  store: RedisStore,
  turn: { key: string; sourceId: string; source: { kind: string } },
) =>
  store.delete(turn.key).catch(() => {
    log.error(`A ${turn.source.kind} run key could not be released`, {
      sourceId: turn.sourceId,
      reason: "redis delete failed",
    });
  });
