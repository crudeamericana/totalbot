import "server-only";
import type { ChannelModule } from "~/modules/channels/types";
import { imessageChannel } from "~/modules/channels/imessage/channel";
import { slackChannel } from "~/modules/channels/slack/channel";
import { telegramChannel } from "~/modules/channels/telegram/channel";

export const channelModules: readonly ChannelModule[] = [
  imessageChannel,
  slackChannel,
  telegramChannel,
];
