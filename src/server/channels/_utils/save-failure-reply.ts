import "server-only";
import { generateId } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import { persistMessages } from "~/server/agent/persist-messages";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

/**
 * Keeps a turn's failure sentence in the thread so it survives a reload, and returns its message id.
 * A turn that failed after its Run started may already have noted it under the Run's id; then that note is reused.
 */
export const saveFailureReply = async (
  db: PrismaClient,
  input: {
    threadId: string;
    botId: string;
    runId: string | undefined;
    text: string;
  },
) => {
  try {
    const noted =
      input.runId === undefined
        ? null
        : await db.message.findFirst({
            where: { id: input.runId, threadId: input.threadId },
            select: { id: true },
          });
    if (noted !== null) return noted.id;
    const id = generateId();
    await persistMessages(db, {
      threadId: input.threadId,
      channel: null,
      speakerBotId: input.botId,
      messages: [
        {
          id,
          role: "assistant",
          parts: [{ type: "text", text: input.text }],
          metadata: { failureNote: true },
        },
      ],
    });
    return id;
  } catch (error) {
    log.warn("Saving a failure reply failed", {
      threadId: input.threadId,
      errorCode: errorCode(error instanceof Error ? error : undefined),
    });
    return generateId();
  }
};
