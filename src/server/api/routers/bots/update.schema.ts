import { z } from "zod";
import { BotPalette, BotShape } from "~/generated/prisma/enums";
import { botName } from "~/server/bots/bot-name.schema";
import { botView } from "./list.schema";

/** A bot to change, and what to change: its color and shape, and its name when given. */
export const updateBotInput = z.object({
  botId: z.string(),
  name: botName.optional(),
  palette: z.enum(BotPalette),
  shape: z.enum(BotShape),
});

export const updateBotOutput = botView;
