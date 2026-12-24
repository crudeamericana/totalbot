import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

export const digest = (value: string) =>
  createHash("sha256").update(value, "utf8").digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export const terminal = new Set(["succeeded", "failed", "cancelled"]);
const filePath = z
  .string()
  .min(1)
  .max(256)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.includes("\\") &&
      !path.includes("\0") &&
      path.split("/").every((p) => p !== "" && p !== "." && p !== ".."),
  );
export const jobPayload = z.discriminatedUnion("op", [
  z.object({ op: z.literal("read_file"), path: filePath }).strict(),
  z.object({ op: z.literal("sha256"), path: filePath }).strict(),
  z
    .object({
      op: z.literal("write_file"),
      path: filePath,
      text: z.string().refine((t) => Buffer.byteLength(t, "utf8") <= 32768),
    })
    .strict(),
]);
export type JobPayload = z.infer<typeof jobPayload>;
export const payloadDigest = (p: JobPayload) =>
  digest(
    JSON.stringify(
      p.op === "write_file"
        ? { op: p.op, path: p.path, text: p.text }
        : { op: p.op, path: p.path },
    ),
  );
const id = z.string().min(1).max(160);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const ownerInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("provision") }).strict(),
  z.object({ action: z.literal("disable") }).strict(),
  z.object({ action: z.literal("reenroll") }).strict(),
  z.object({ action: z.literal("wake") }).strict(),
  z.object({ action: z.literal("list") }).strict(),
  z
    .object({
      action: z.literal("create"),
      botId: id,
      idem: id,
      payload: jobPayload,
      requireApproval: z.boolean().default(true),
    })
    .strict(),
  z.object({ action: z.literal("status"), id }).strict(),
  z.object({ action: z.literal("cancel"), id }).strict(),
  z
    .object({
      action: z.literal("approve"),
      id,
      expectedHash: hash,
      approved: z.boolean(),
    })
    .strict(),
]);
const output = z
  .object({
    path: filePath,
    sha256: hash,
    bytes: z.number().int().min(0).max(32768),
    text: z.string().max(32768).optional(),
  })
  .strict();
export const workerInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enroll") }).strict(),
  z.object({ action: z.literal("lease") }).strict(),
  z.object({ action: z.literal("running"), id, lease: id }).strict(),
  z.object({ action: z.literal("heartbeat"), id, lease: id }).strict(),
  z
    .object({ action: z.literal("succeeded"), id, lease: id, result: output })
    .strict(),
  z.object({ action: z.literal("failed"), id, lease: id }).strict(),
]);
