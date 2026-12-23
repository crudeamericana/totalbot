import { z } from "zod";

/**
 * Botstack's UIMessage metadata. `failureNote` marks a reply whose last part is a failure or stop note:
 * people see it, the model never does. `createdAt` (ISO time) places a message on the page's day headings.
 * `routine` and `trigger` name what produced the message.
 */
export const messageMetadataSchema = z.object({
  failureNote: z.literal(true).optional(),
  createdAt: z.iso.datetime().optional(),
  routine: z.object({ id: z.string(), name: z.string() }).optional(),
  trigger: z.object({ id: z.string(), name: z.string() }).optional(),
});

export type MessageMetadata = z.infer<typeof messageMetadataSchema>;
