import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelNames } from "~/server/channels/channel-names";

/** A trigger as the Activity tab lists it. */
export const toTriggerRow = (subscription: {
  id: string;
  name: string;
  instructions: string | null;
  outputChannels: ChannelId[];
  enabled: boolean;
}) => ({
  id: subscription.id,
  name: subscription.name,
  instructions: subscription.instructions ?? "",
  channels: subscription.outputChannels,
  channelNames: subscription.outputChannels.map(
    (channel) => channelNames[channel],
  ),
  enabled: subscription.enabled,
});
