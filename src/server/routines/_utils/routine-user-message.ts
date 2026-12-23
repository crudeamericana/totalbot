import "server-only";
import type { UIMessage } from "ai";
import type { MessageMetadata } from "~/server/agent/message-metadata.schema";

/** The routine's prompt as the user message of its turn, marked with the routine so the thread can show it. */
export const routineUserMessage = (routine: {
  id: string;
  name: string;
  prompt: string;
}): UIMessage<MessageMetadata> => ({
  id: crypto.randomUUID(),
  role: "user",
  metadata: { routine: { id: routine.id, name: routine.name } },
  parts: [{ type: "text", text: routine.prompt }],
});
