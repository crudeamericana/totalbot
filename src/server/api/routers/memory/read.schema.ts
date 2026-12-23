import { z } from "zod";

export const readMemoryInput = z.object({
  botId: z.string(),
  path: z.string(),
});

export const readMemoryOutput = z.object({ text: z.string() });
