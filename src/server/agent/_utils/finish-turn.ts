import "server-only";
import { isToolUIPart, type UIMessage } from "ai";
import type { ChannelId } from "~/generated/prisma/enums";
import type { PrismaClient } from "~/generated/prisma/client";
import { persistMessages } from "~/server/agent/persist-messages";

/** Saves the reply and closes the Run; a failure is recorded on the Run and posted as a marked note in the reply. */
export const finishTurn = async (
  db: PrismaClient,
  turn: {
    runId: string;
    threadId: string;
    channel: ChannelId | null;
    botId: string;
    responseMessage: UIMessage;
    failureMessage: string | null;
    /** A routine's output that did not reach a channel: fails the Run, but the reply stands without a note. */
    deliveryFailure?: string | null;
  },
) => {
  const error = turn.failureMessage;
  // A stopped or failed turn keeps its sentence first, then what could not be delivered.
  const runError =
    [error, turn.deliveryFailure].filter((text) => text != null).join(" ") ||
    null;
  const parts =
    error === null
      ? turn.responseMessage.parts
      : [...turn.responseMessage.parts, { type: "text" as const, text: error }];
  await persistMessages(db, {
    threadId: turn.threadId,
    channel: turn.channel,
    speakerBotId: turn.botId,
    messages: [
      {
        ...turn.responseMessage,
        id: turn.runId,
        parts,
        metadata: error === null ? undefined : { failureNote: true },
      },
    ],
  });
  await db.run.update({
    where: { id: turn.runId },
    data: {
      status: runError === null ? "succeeded" : "failed",
      error: runError,
      toolCalls: turn.responseMessage.parts.filter(isToolUIPart).length,
      finishedAt: new Date(),
    },
  });
};
