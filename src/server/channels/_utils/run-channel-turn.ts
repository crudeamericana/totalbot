import "server-only";
import { z } from "zod";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/modules/channels/types";
import type { AgentDeps } from "~/server/agent/agent-deps";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import { loadThreadMessages } from "~/server/channels/_utils/load-thread-messages";
import { saveChannelMessage } from "~/server/channels/_utils/save-channel-message";
import { saveFailureReply } from "~/server/channels/_utils/save-failure-reply";
import { channelTurnDeadlineMilliseconds } from "~/server/clients/turn-limits";

const partsSchema = z.array(
  z.object({ type: z.string(), text: z.string().optional() }),
);

/**
 * Saves the message, runs the bot's turn to the end and returns the whole reply as saved (a failed turn's
 * reply ends with its failure sentence). A turn that cannot start returns that sentence, noted in the thread.
 * The turn stops at its deadline, so the function is still alive to send what it has: a channel never goes silent.
 */
export const runChannelTurn = async (
  deps: {
    db: PrismaClient;
    agentDeps?: AgentDeps;
    turnDeadlineMilliseconds?: number;
  },
  input: { botId: string; channel: ChannelId; text: string },
): Promise<string> => {
  const { db } = deps;
  const threadId = await saveChannelMessage(db, input);
  const messages = await loadThreadMessages(db, threadId);
  const started: { runId?: string } = {};
  const turn = await runBotTurn(
    {
      botId: input.botId,
      messages,
      source: { kind: "chat", threadId, channel: input.channel },
      abortSignal: AbortSignal.timeout(
        deps.turnDeadlineMilliseconds ?? channelTurnDeadlineMilliseconds,
      ),
      onRunStarted: (runId) => {
        started.runId = runId;
      },
    },
    deps.agentDeps,
  ).catch(async (error: unknown) => {
    const text = userMessageOf(error);
    await saveFailureReply(db, {
      threadId,
      botId: input.botId,
      runId: started.runId,
      text,
    });
    return { failure: text };
  });
  if ("failure" in turn) return turn.failure;
  await turn.finished;
  const failureMessage = await turn.failureMessage;
  const saved = await db.message.findUnique({
    where: { id: turn.runId },
    select: { parts: true },
  });
  const parts = partsSchema.safeParse(saved?.parts);
  const text = parts.success
    ? parts.data
        .flatMap((part) =>
          part.type === "text" && part.text !== undefined ? [part.text] : [],
        )
        .join("\n\n")
    : "";
  // An unsaved reply leaves only the failure sentence; a turn that only used tools still answers.
  return text === "" ? (failureMessage ?? "Done.") : text;
};
