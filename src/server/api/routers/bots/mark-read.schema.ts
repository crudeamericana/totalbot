import { z } from "zod";

export const markBotReadInput = z.object({ botId: z.string() });
export const markBotReadOutput = z.object({ ok: z.literal(true) });
