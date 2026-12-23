import { z } from "zod";

export const removeBotInput = z.object({ botId: z.string() });

/** `nextBotId` is the bot to go to now (the owner's main bot), or null when none are left. */
export const removeBotOutput = z.object({
  id: z.string(),
  nextBotId: z.string().nullable(),
});
