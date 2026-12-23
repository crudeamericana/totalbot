import { z } from "zod";

export const triggerFiredMessage = z.object({
  subscriptionId: z.string(),
  webhookId: z.string(),
  receivedAt: z.iso.datetime(),
  event: z.object({
    triggerSlug: z.string(),
    toolkitSlug: z.string(),
    payloadText: z.string(),
  }),
});

export type TriggerFiredMessage = z.infer<typeof triggerFiredMessage>;
