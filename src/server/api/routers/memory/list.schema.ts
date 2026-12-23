import { z } from "zod";

/** `path` is relative to its folder and starts with `bot/` or `owner/`, so `memory.read` knows the scope. */
export const memoryFile = z.object({ path: z.string(), label: z.string() });

export const listMemoryInput = z.object({ botId: z.string() });

export const listMemoryOutput = z.object({
  thisBot: z.array(memoryFile),
  aboutYou: z.array(memoryFile),
});
