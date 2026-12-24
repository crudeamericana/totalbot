import "server-only";
import { env } from "~/env";
import type { ChannelModule } from "~/modules/channels/types";
import { imessageChannel } from "~/modules/channels/imessage/channel";
import { slackChannel } from "~/modules/channels/slack/channel";
import { telegramChannel } from "~/modules/channels/telegram/channel";

const selectedChannels: readonly ChannelModule[] = [
  imessageChannel,
  slackChannel,
  telegramChannel,
];
export const channelModules: readonly ChannelModule[] =
  env.ZIPBOT_LOCAL_WEB_ONLY === "1" ? [] : selectedChannels;
