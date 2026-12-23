import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

/**
 * One channel as Settings shows it: `connected` is null until the person connects it. `pending` is set while a Slack
 * link waits for `@<botName> link <code>`; `code` is null once it expired.
 */
export const channelView = z.object({
  id: z.enum(ChannelId),
  connected: z.object({ label: z.string(), detail: z.string() }).nullable(),
  pending: z
    .object({ botName: z.string(), code: z.string().nullable() })
    .optional(),
});

export const listChannelsOutput = z.object({ channels: z.array(channelView) });
