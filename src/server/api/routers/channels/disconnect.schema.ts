import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

export const disconnectInput = z.object({ channel: z.enum(ChannelId) });

/** How many of the owner's links for the channel were removed. */
export const disconnectOutput = z.object({ removed: z.number().int() });
