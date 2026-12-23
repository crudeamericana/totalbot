import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

export const findTriggersInput = z.object({
  toolkit: z
    .string()
    .min(1)
    .describe("The app's slug, such as gmail or github."),
});

export const subscribeTriggerInput = z.object({
  slug: z
    .string()
    .min(1)
    .describe("The trigger type's slug, as find_triggers returned it."),
  config: z
    .record(z.string(), z.json())
    .describe("Values for the config fields find_triggers listed."),
  instructions: z
    .string()
    .min(1)
    .describe("What the bot does each time the event happens."),
  output: z
    .object({
      format: z
        .string()
        .min(1)
        .describe("What the final message should look like, in words."),
      channels: z
        .array(z.enum(ChannelId))
        .describe(
          "Linked channels to send it to; empty keeps it in this thread.",
        ),
    })
    .nullable()
    .describe("The final message to deliver, or null for none."),
});

export const listTriggersInput = z.object({});

export const deleteTriggerInput = z.object({ id: z.string() });
