import { z } from "zod";

export const composerInput = z.object({
  text: z
    .string()
    .trim()
    .min(1, { error: "Write a message first." })
    .max(20_000, {
      error: "That message is too long. Keep it under 20,000 characters.",
    }),
});
