import type { UIMessage } from "ai";
import type { z } from "zod";

import type { MessageMetadata } from "~/server/agent/message-metadata.schema";
import type { botView } from "~/server/api/routers/bots/list.schema";

/** A web chat message: the AI SDK's, with Botstack's metadata (`failureNote`). */
export type ChatMessage = UIMessage<MessageMetadata>;

/** The bot a chat page talks to: the page loads it, then `bots.list` keeps it current as it is renamed and restyled. */
export type ChatBot = Pick<
  z.infer<typeof botView>,
  "id" | "name" | "palette" | "shape" | "isMain"
>;
