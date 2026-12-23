import { z } from "zod";
import { ChannelId } from "~/generated/prisma/enums";

const routineOutput = z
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
  .describe("The final message to deliver, or null for none.");

const routineFields = {
  name: z.string().min(1).max(80),
  cron: z
    .string()
    .describe("A 5-field cron expression, at most once every 15 minutes."),
  timezone: z.string().describe("An IANA time zone such as America/Toronto."),
  prompt: z.string().min(1).describe("What the bot does on each run."),
  output: routineOutput,
};

export const createRoutineInput = z.object(routineFields);

export const updateRoutineInput = z.object({
  id: z.string(),
  name: routineFields.name.optional(),
  cron: routineFields.cron.optional(),
  timezone: routineFields.timezone.optional(),
  prompt: routineFields.prompt.optional(),
  output: routineFields.output.optional(),
});

export const deleteRoutineInput = z.object({ id: z.string() });

export const listRoutinesInput = z.object({});
