import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";

export const channelNames: Record<ChannelId, string> = {
  slack: "Slack",
  imessage: "iMessage",
  telegram: "Telegram",
};
