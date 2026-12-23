import { z } from "zod";

export const finishConnectInput = z.object({
  status: z.enum(["success", "failed"]),
  newAccountId: z.string().optional(),
  replaceAccountId: z.string().optional(),
});

export const finishConnectOutput = z.object({ ok: z.literal(true) });

export type FinishConnectInput = z.infer<typeof finishConnectInput>;
