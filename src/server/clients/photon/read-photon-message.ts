import "server-only";
import { z } from "zod";

const personText = z.object({
  type: z.literal("message.received"),
  data: z.object({
    object: z.object({
      platform: z.string(),
      content: z.object({
        type: z.literal("text"),
        text: z.string().trim().min(1),
      }),
      sentBy: z.object({ handle: z.string().min(1), kind: z.literal("human") }),
      receivedBy: z.object({ id: z.string().min(1) }),
      space: z.object({ id: z.string().min(1) }),
    }),
  }),
});

/** A person's text on `platform`, or null for anything else (other events, the agent's own messages, attachments, the other platform). */
export const readPhotonMessage = (event: object, platform: string) => {
  const parsed = personText.safeParse(event);
  if (!parsed.success) return null;
  const message = parsed.data.data.object;
  if (message.platform !== platform) return null;
  return {
    handle: message.sentBy.handle,
    text: message.content.text,
    spaceId: message.space.id,
    agentId: message.receivedBy.id,
  };
};
