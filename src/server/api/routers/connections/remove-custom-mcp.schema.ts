import { z } from "zod";

export const removeCustomMcpInput = z.object({ slug: z.string().min(1) });

export const removeCustomMcpOutput = z.object({ ok: z.literal(true) });
