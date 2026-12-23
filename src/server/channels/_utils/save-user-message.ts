import "server-only";
import { generateId, type UIMessage } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import { persistMessages } from "~/server/agent/persist-messages";

/** Saves the new user message; returns it as saved, which may carry a fresh server id. */
export const saveUserMessage = async (
  db: PrismaClient,
  input: { threadId: string; botId: string; message: UIMessage },
) => {
  const existing = await db.message.findUnique({
    where: { id: input.message.id },
    select: { threadId: true },
  });
  // The browser picks message ids; one already used in another thread would be skipped by the upsert.
  const message =
    existing !== null && existing.threadId !== input.threadId
      ? { ...input.message, id: generateId() }
      : input.message;
  await persistMessages(db, {
    threadId: input.threadId,
    channel: null,
    speakerBotId: input.botId,
    messages: [message],
  });
  return message;
};
