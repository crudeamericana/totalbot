import { z } from "zod";
export const address = z.email().max(254);
export const apiKey = z
  .string()
  .min(20)
  .max(512)
  .regex(/^am_[A-Za-z0-9_-]+$/);
// Preserve potentially case-sensitive local parts; normalize only domain.
export const recipient = address.transform((v) => {
  const i = v.lastIndexOf("@");
  return v.slice(0, i + 1) + v.slice(i + 1).toLowerCase();
});
export const recipients = z
  .array(recipient)
  .min(1)
  .max(10)
  .transform((v) => [...new Set(v)]);
export const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("connect"), inbox: address, key: apiKey }),
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("disconnect") }),
  z.strictObject({ action: z.literal("enableSend"), key: apiKey, recipients }),
  z.strictObject({ action: z.literal("disableSend") }),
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
export const messageId = z
  .string()
  .min(1)
  .max(512)
  .refine((v) => v !== "." && v !== ".." && !/[\/\\\x00-\x1f\x7f]/.test(v));
export const draft = z.strictObject({
  to: recipient,
  subject: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((v) => !/[\r\n\x00]/.test(v)),
  text: z
    .string()
    .min(1)
    .max(8000)
    .refine((v) => v.trim().length > 0 && !v.includes("\x00")),
});
export const messageDetail = z.object({
  inbox_id: address,
  message_id: messageId,
  from: z.string().max(1024),
  subject: z.string().max(4096).optional(),
  timestamp: z.iso.datetime({ offset: true }),
  extracted_text: z.string().max(262144).nullish(),
  text: z.string().max(262144).nullish(),
});
export const sendReceipt = z.object({
  message_id: messageId,
  thread_id: z.string().min(1).max(512),
});
