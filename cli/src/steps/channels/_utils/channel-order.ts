import type { ChannelId } from "../../../prune/selection.ts";

/** Channels are always set up in this order, whatever order they were picked in. */
export const channelOrder: ChannelId[] = ["telegram", "imessage", "slack"];
