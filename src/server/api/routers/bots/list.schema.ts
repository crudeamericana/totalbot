import { z } from "zod";
import { BotPalette, BotShape } from "~/generated/prisma/enums";

/** A bot as the app shows it; `isMain` marks the one that answers channels. */
export const botView = z.object({
  id: z.string(),
  name: z.string(),
  palette: z.enum(BotPalette),
  shape: z.enum(BotShape),
  isMain: z.boolean(),
  createdAt: z.date(),
});

/**
 * `working`: the bot has a turn still running (a chat, routine or trigger), wherever it started.
 * `unread`: it wrote in its chat after you last had that chat open.
 */
export const listBotsOutput = z.array(
  botView.extend({ working: z.boolean(), unread: z.boolean() }),
);
