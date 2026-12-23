import type { ChannelId } from "../../../prune/selection.ts";

/** How a channel is named in commit messages and copy. */
export const channelLabel: Record<ChannelId, string> = {
  telegram: "Telegram",
  imessage: "iMessage",
  slack: "Slack",
};
