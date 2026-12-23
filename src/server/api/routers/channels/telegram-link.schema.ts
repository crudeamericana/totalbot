import { z } from "zod";

/** `code` is the link's code alone, for a person to send the bot if Telegram drops it from the link. */
export const telegramLinkOutput = z.object({
  url: z.url(),
  code: z.string().min(1),
});
