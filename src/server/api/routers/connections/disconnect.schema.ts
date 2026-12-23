import { z } from "zod";

export const disconnectInput = z.object({ accountId: z.string().min(1) });

export const disconnectOutput = z.object({ ok: z.literal(true) });
