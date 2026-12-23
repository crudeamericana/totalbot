import { z } from "zod";
import { webChatId } from "~/server/channels/web-chat.schema";

export const stopChatInput = z.object({ threadId: webChatId });
