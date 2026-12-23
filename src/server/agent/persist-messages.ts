import "server-only";
import type { UIMessage } from "ai";
import { z } from "zod";
import type { ChannelId } from "~/generated/prisma/enums";
import type { PrismaClient } from "~/generated/prisma/client";
import { messageMetadataSchema } from "~/server/agent/message-metadata.schema";

// Round-trips through JSON so `undefined` fields drop out, then checks the result is JSON.
const partsJsonSchema = z.array(z.json());

/**
 * Saves a turn's messages, keyed by the UIMessage id so callers can repeat them safely:
 * a user message that already exists is left alone, an assistant message gets its latest parts and metadata.
 */
export const persistMessages = async (
  db: PrismaClient,
  input: {
    threadId: string;
    channel: ChannelId | null;
    speakerBotId: string;
    messages: UIMessage[];
  },
) => {
  await db.$transaction(
    input.messages.map((message) => {
      const parts = partsJsonSchema.parse(
        JSON.parse(JSON.stringify(message.parts)),
      );
      const metadata = messageMetadataSchema.optional().parse(message.metadata);
      const isAssistant = message.role === "assistant";
      return db.message.upsert({
        where: { id: message.id },
        create: {
          id: message.id,
          threadId: input.threadId,
          botId: isAssistant ? input.speakerBotId : null,
          channel: input.channel,
          role: message.role,
          parts,
          metadata,
        },
        update: isAssistant ? { parts, metadata } : {},
      });
    }),
  );
};
