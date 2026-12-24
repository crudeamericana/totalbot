import { z } from "zod";
export const address = z.email().max(254);
export const apiKey = z
  .string()
  .min(20)
  .max(512)
  .regex(/^am_[A-Za-z0-9_-]+$/);
export const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("connect"), inbox: address, key: apiKey }),
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("disconnect") }),
]);
export const identity = z.object({ inbox_id: address, email: address });
export const messageList = z.object({
  messages: z
    .array(
      z.object({
        message_id: z.string().min(1).max(512),
        inbox_id: address,
        from: z.string().max(1024),
        subject: z.string().max(4096).optional(),
        timestamp: z.iso.datetime({ offset: true }),
      }),
    )
    .max(20),
});
