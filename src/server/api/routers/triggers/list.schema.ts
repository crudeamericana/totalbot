import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

/** A trigger as the Activity tab shows it. */
export const triggerRow = z.object({
  id: z.string(),
  name: z.string(),
  instructions: z.string(),
  channels: z.array(z.enum(ChannelId)),
  /** The channels as people know them ("Telegram"), in the order of `channels`. */
  channelNames: z.array(z.string()),
  enabled: z.boolean(),
});

export const listTriggersInput = z.object({ botId: z.string() });
export const listTriggersOutput = z.array(triggerRow);
