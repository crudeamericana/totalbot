import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

/** A routine as the Activity tab shows it; the schedule is in words, never the cron. */
export const routineRow = z.object({
  id: z.string(),
  name: z.string(),
  schedule: z.string(),
  channels: z.array(z.enum(ChannelId)),
  /** The channels as people know them ("Telegram"), in the order of `channels`. */
  channelNames: z.array(z.string()),
  enabled: z.boolean(),
});

export const listRoutinesInput = z.object({ botId: z.string() });
export const listRoutinesOutput = z.array(routineRow);
