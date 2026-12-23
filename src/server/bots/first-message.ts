import "server-only";
import { generateId } from "ai";

import type { PrismaClient } from "~/generated/prisma/client";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

/** What a new bot says first, so its chat opens with it asking how it can help, not a blank page. */
export const firstMessageText = (input: {
  botName: string;
  ownerName: string;
}) => {
  const firstName = input.ownerName.trim().split(/\s+/)[0] ?? "";
  const hello = firstName === "" ? "Hi" : `Hi ${firstName}`;
  return `${hello}, I'm ${input.botName}. What would you like me to help you with? It can be a one-off task or something you'd like me to handle regularly.`;
};

/**
 * Opens a new bot's thread with its first message, as if it had written it. A failure is logged and
 * left there: the bot still works, and its chat opens on "Say hello" instead.
 */
export const writeFirstMessage = async (
  db: PrismaClient,
  input: { botId: string; botName: string; ownerName: string },
) => {
  await db.thread
    .create({
      data: {
        botId: input.botId,
        messages: {
          create: {
            id: generateId(),
            botId: input.botId,
            role: "assistant",
            parts: [{ type: "text", text: firstMessageText(input) }],
          },
        },
      },
    })
    .catch((error: Error) => {
      log.warn("New bot's first message was not saved", {
        botId: input.botId,
        errorCode: errorCode(error),
      });
    });
};
