import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { describeSchedule } from "~/server/routines/describe-schedule";

/** What the bot sees of a routine: the schedule in words, never the cron or the next instant. */
export const routineSummary = (routine: {
  id: string;
  name: string;
  cron: string;
  timezone: string;
  enabled: boolean;
  outputFormat: string | null;
  outputChannels: ChannelId[];
}) => ({
  id: routine.id,
  name: routine.name,
  schedule: describeSchedule(routine.cron),
  timezone: routine.timezone,
  enabled: routine.enabled,
  output:
    routine.outputFormat === null
      ? null
      : { format: routine.outputFormat, channels: routine.outputChannels },
});
