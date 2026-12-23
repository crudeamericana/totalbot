import { z } from "zod";

/** A bot's name: what `@name` matches in channels, so it stays short and plain. */
export const botName = z
  .string()
  .trim()
  .min(1, "Give your bot a name.")
  .max(32, "Keep the name to 32 characters or fewer.")
  .regex(
    /^[\p{L}\p{N} _-]*$/u,
    "Use letters, numbers, spaces, dashes or underscores.",
  );
