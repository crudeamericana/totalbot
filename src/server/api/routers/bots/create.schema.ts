import { z } from "zod";
import { BotPalette, BotShape } from "~/generated/prisma/enums";
import { botName } from "~/server/bots/bot-name.schema";
import { botView } from "./list.schema";

/** What a person chooses for a new bot: its name and its look. */
export const createBotInput = z.object({
  name: botName,
  palette: z.enum(BotPalette),
  shape: z.enum(BotShape),
});

export const createBotOutput = botView;
