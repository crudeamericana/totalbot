import "server-only";
import { generateId } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/modules/channels/types";
import { persistMessages } from "~/server/agent/persist-messages";

/** Saves a channel message to the bot's one thread (shared with web chat, created if new) and returns the thread's id. */
export const saveChannelMessage = async (
  db: PrismaClient,
  input: { botId: string; channel: ChannelId; text: string },
) => {
  const thread = await db.thread.upsert({
    where: { botId: input.botId },
    create: { botId: input.botId },
    update: {},
    select: { id: true },
  });
  await persistMessages(db, {
    threadId: thread.id,
    channel: input.channel,
    speakerBotId: input.botId,
    messages: [
      {
        id: generateId(),
        role: "user",
        parts: [{ type: "text", text: input.text }],
      },
    ],
  });
  return thread.id;
};
