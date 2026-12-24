import { z } from "zod";
import { draft, messageId } from "~/server/agent-mail/contract";
export const proposal = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("detail"), messageId }),
  z.strictObject({ op: z.literal("send"), draft }),
]);
export const payload = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({
    op: z.literal("detail"),
    messageId,
    from: z.string().max(1024),
    subject: z.string().max(4096),
  }),
  z.strictObject({ op: z.literal("send"), draft }),
]);
export const actionId = z.uuid();
export const ownerInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("decide"),
    id: actionId,
    digest: z.string().regex(/^[0-9a-f]{64}$/),
    approve: z.boolean(),
  }),
]);
