import type { ChannelId } from "../../prune/selection.ts";
import type { ChannelContext, ChannelSetup } from "./channel-setup.ts";
import { channelOrder } from "./_utils/channel-order.ts";

/** Connects each picked channel to the deployed bot, in channel order. */
export async function connectChannels(input: {
  channels: ChannelId[];
  setups: Record<ChannelId, ChannelSetup>;
  context: ChannelContext;
}): Promise<void> {
  for (const id of channelOrder.filter((c) => input.channels.includes(c)))
    await input.setups[id].connect(input.context);
}
