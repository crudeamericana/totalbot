import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelNames } from "~/server/channels/channel-names";
import { describeSchedule } from "~/server/routines/describe-schedule";

/** A routine as the Activity tab lists it. */
export const toRoutineRow = (routine: {
  id: string;
  name: string;
  cron: string;
  enabled: boolean;
  outputChannels: ChannelId[];
}) => ({
  id: routine.id,
  name: routine.name,
  schedule: describeSchedule(routine.cron),
  channels: routine.outputChannels,
  channelNames: routine.outputChannels.map((channel) => channelNames[channel]),
  enabled: routine.enabled,
});
